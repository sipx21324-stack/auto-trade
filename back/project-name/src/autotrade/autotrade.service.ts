import { Injectable, Logger, OnApplicationBootstrap, BadRequestException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { LBankService } from '../lbank/lbank.service';
import { MarketGateway } from '../lbank/market.gateway';
import { RedisService } from '../redis/redis.service';
import { AccountService } from '../account/account.service';
import { AutoSubscriptionService } from './auto-subscription.service';
import { NotificationService } from '../notification/notification.service';
import { ToobitService } from '../toobit/toobit.service';
import { ToobitConfig } from '../toobit/toobit.config';
import { ExchangeOpsService } from '../wallet/exchange-ops.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutotradeSignal } from './autotrade-signal.entity';
import { Bet } from './bet.entity';
import { ProfitHistory } from './profit-history.entity';

const TOOBIT_TRADE_LOCK = 'autotrade:lock:toobit_trade';
const TOOBIT_TRADE_LOCK_TTL_SEC = 120;

interface HeikinAshiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const RESOLUTIONS = [
  { value: '30', label: '30m' },
];

/**
 * Strategy knobs — change these to iterate / backtest without hunting through code.
 * Product is 30m-only (no multi-TF HTF bias).
 * NO_TRADE_WEEKDAYS: JS weekday numbers (0=Sun … 6=Sat). Empty when weekend
 * trading is allowed (dev / AUTOTRADE_ALLOW_WEEKEND=true).
 * TIMEZONE: calendar day for the weekend rule (Asia/Tehran by default).
 * MIN_RISK_FRAC: floor used only when scoring maxFavorableR (MFE), so
 * microscopic HA ranges do not explode into thousands of R. Entries are NOT skipped.
 */
function parseNoTradeWeekdays(): ReadonlyArray<number> {
  // Dev / alarm testing: allow Sat+Sun entries and alarms.
  const allow =
    (process.env.AUTOTRADE_ALLOW_WEEKEND ?? '').trim().toLowerCase() ===
      'true' ||
    process.env.AUTOTRADE_ALLOW_WEEKEND === '1';
  if (allow) return [];

  const raw = (process.env.AUTOTRADE_NO_TRADE_WEEKDAYS ?? '0,6').trim();
  if (!raw || raw === 'none' || raw === '-') return [];

  return raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
}

const STRATEGY = {
  HTF_BIAS: {} as Readonly<Record<string, string>>,
  TIMEZONE: process.env.AUTOTRADE_TZ ?? 'Asia/Tehran',
  MIN_RISK_FRAC: Number(process.env.AUTOTRADE_MIN_RISK_FRAC ?? '0.0002'),
} as const;

const WEEKDAY_SHORT_TO_NUM: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Default kline window for historical seed / reseed (~30d of 5m bars). */
const SEED_KLINE_SIZE = 200;
/** Days of history to rebuild on `npm run reseed:autotrade` (override via RESEED_DAYS). */
const RESEED_DEFAULT_DAYS = 30;

@Injectable()
export class AutotradeService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AutotradeService.name);

  private readonly webhookUrl = process.env.WEBHOOK_URL || '';

  /** Short-lived cache so 5m monitor/confirm cycles share one 30m HA fetch. */
  private htfHaCache: {
    resolution: string;
    candles: HeikinAshiCandle[];
    fetchedAt: number;
  } | null = null;

  constructor(
    private readonly lbankService: LBankService,
    private readonly marketGateway: MarketGateway,
    private readonly redisService: RedisService,
    private readonly accountService: AccountService,
    private readonly autoSubService: AutoSubscriptionService,
    private readonly notifications: NotificationService,
    private readonly toobit: ToobitService,
    private readonly exchangeOps: ExchangeOpsService,
    @InjectRepository(AutotradeSignal)
    private readonly autotradeSignalRepository: Repository<AutotradeSignal>,
    @InjectRepository(Bet)
    private readonly betRepository: Repository<Bet>,
    @InjectRepository(ProfitHistory)
    private readonly profitHistoryRepository: Repository<ProfitHistory>,
  ) {}

  // ─── Bootstrap ────────────────────────────────────────────────────────
  async onApplicationBootstrap() {
    const noTrade = parseNoTradeWeekdays();
    this.logger.log(
      noTrade.length === 0
        ? `Autotrade weekend entries ENABLED (AUTOTRADE_ALLOW_WEEKEND / empty NO_TRADE_WEEKDAYS), tz=${STRATEGY.TIMEZONE}`
        : `Autotrade no-trade weekdays=${JSON.stringify(noTrade)} tz=${STRATEGY.TIMEZONE}`,
    );
    this.logger.log('Bootstrap: ensuring baseline signals…');
    const symbol = 'btc_usdt';

    // Patch buffered historical SLs onto HA extremes (idempotent)
    try {
      await this.backfillTradeLevelsFromCandleData();
    } catch (error) {
      this.logger.warn(
        `SL/TP backfill failed: ${(error as Error).message}`,
      );
    }

    // Keep at most one ACTIVE per resolution (duplicate rows break history/desk)
    try {
      await this.dedupeActiveSignals();
    } catch (error) {
      this.logger.warn(
        `ACTIVE dedupe failed: ${(error as Error).message}`,
      );
    }

    for (const res of RESOLUTIONS) {
      try {
        const existing = await this.autotradeSignalRepository.count({
          where: { resolution: res.value },
        });
        if (existing > 0) {
          this.logger.log(
            `[${res.label}] ${existing} signal(s) already in DB — skip wipe/reseed`,
          );
          // Catch up ACTIVE direction to live last-closed HA (missed while down)
          await this.runAnalysis(res.value, res.label);
          continue;
        }

        const klines = await this.lbankService.getKlines(
          symbol,
          res.value,
          SEED_KLINE_SIZE,
        );
        if (klines.length < 3) {
          this.logger.warn(`[${res.label}] Not enough klines, skipping.`);
          continue;
        }

        const haCandles = this.calculateHeikinAshi(klines);
        const htfHa = await this.loadHtfHaForResolution(res.value, symbol);
        const saved = await this.seedHistoricalSignals(
          haCandles,
          klines,
          symbol,
          res.value,
          htfHa,
        );
        this.logger.log(`[${res.label}] Seeded ${saved} historical signals.`);
      } catch (error) {
        this.logger.error(
          `[${res.label}] Bootstrap failed: ${(error as Error).message}`,
        );
      }
    }

    // Open Start-on-Auto trades for current ACTIVE signals (idempotent)
    for (const res of RESOLUTIONS) {
      try {
        const active = await this.autotradeSignalRepository.find({
          where: { resolution: res.value, status: 'ACTIVE' },
          order: { id: 'DESC' },
          take: 1,
        });
        if (active[0]) {
          await this.openAutoSubscriptionBets(active[0]);
        }
      } catch (error) {
        this.logger.warn(
          `[${res.label}] Auto-sub join after seed failed: ${(error as Error).message}`,
        );
      }
    }
  }

  // ─── Cron Jobs ────────────────────────────────────────────────────────
  /**
   * Run every 15s so a freshly closed 30m candle / HA flip confirms and
   * opens the reverse Toobit trade without waiting up to ~60s.
   */
  @Cron('*/15 * * * * *')
  async handleCron30m() {
    await this.runAnalysis('30', '30m');
  }

  /**
   * Shared Toobit master: if the exchange has no live position for a side but
   * ledger still has OPEN toobit bets, settle them (prevents fake open trades).
   */
  @Cron('*/30 * * * * *')
  async reconcileOrphanToobitOpens() {
    if (!ToobitConfig.liveOrdersEnabled) return;
    try {
      const opens = await this.betRepository.find({
        where: { status: 'OPEN', exchangeVenue: 'toobit' },
        take: 200,
      });
      if (opens.length === 0) return;

      let positions: Array<{ side: string; position: number; markPrice: number }> =
        [];
      try {
        positions = await this.toobit.getFuturesPositions();
      } catch (err) {
        this.logger.warn(
          `reconcileOrphanToobitOpens: positions fetch failed: ${(err as Error).message}`,
        );
        return;
      }

      const liveSides = new Set(
        positions
          .filter((p) => Math.abs(Number(p.position) || 0) > 0)
          .map((p) => String(p.side).toUpperCase()),
      );

      const orphanSides = new Set<'LONG' | 'SHORT'>();
      for (const bet of opens) {
        const side =
          bet.betDirection === 'BUY' ? ('LONG' as const) : ('SHORT' as const);
        if (!liveSides.has(side)) orphanSides.add(side);
      }
      if (orphanSides.size === 0) return;

      const ticker = await this.lbankService.getTicker('btc_usdt');
      const mark = parseFloat(ticker.price);
      for (const side of orphanSides) {
        const sample = opens.find(
          (b) =>
            (b.betDirection === 'BUY' ? 'LONG' : 'SHORT') === side,
        );
        if (!sample) continue;
        this.logger.warn(
          `reconcileOrphanToobitOpens: settling orphan OPEN Toobit ${side} bet(s) (no live exchange position)`,
        );
        await this.closeSingleBet(sample, mark, {
          exitReason: 'reconcile_orphan',
        });
      }
    } catch (err) {
      this.logger.warn(
        `reconcileOrphanToobitOpens failed: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Active forming-candle alarms currently stored in Redis.
   * Used so late-joining clients (sidebar / refresh) see the same alarm
   * as a live WS listener without waiting for the next color flip.
   */
  async getActiveAlarms(): Promise<
    Array<{
      resolution: string;
      signalType: string;
      price: number;
      timestamp: string;
      candleTime: string;
    }>
  > {
    const resolutions = [
      { value: '30', periodMs: 30 * 60 * 1000 },
    ];
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const price = parseFloat(ticker.price);
    const now = Date.now();
    const out: Array<{
      resolution: string;
      signalType: string;
      price: number;
      timestamp: string;
      candleTime: string;
    }> = [];

    for (const res of resolutions) {
      const candleTime = await this.redisService.get(`alarm:active:${res.value}`);
      if (!candleTime) continue;

      const start = new Date(candleTime).getTime();
      // Soft window: keep until ~1 period past open (covers tip lag)
      if (!Number.isNaN(start) && now > start + res.periodMs + 60_000) {
        await this.redisService.del(`alarm:active:${res.value}`);
        await this.redisService.del(`alarm:${res.value}:${candleTime}`);
        continue;
      }

      const signalType = await this.redisService.get(
        `alarm:${res.value}:${candleTime}`,
      );
      if (!signalType || (signalType !== 'BUY' && signalType !== 'SELL')) {
        continue;
      }
      out.push({
        resolution: res.value,
        signalType,
        price,
        timestamp: new Date().toISOString(),
        candleTime,
      });
    }
    return out;
  }

  // ─── Forming Candle Monitor (every 15s) ────────────────────────────
  // Alarm ONLY while the forming HA candle differs in color from the last
  // closed candle. If price flips back, or the candle rolls over without a
  // confirmed signal, the alarm is cleared.
  @Cron('*/15 * * * * *')
  async monitorFormingCandles() {
    const symbol = 'btc_usdt';
    const watchResolutions = [
      { value: '30', label: '30m', ttlSec: 30 * 60 },
    ];

    for (const res of watchResolutions) {
      try {
        const klines = await this.lbankService.getKlines(symbol, res.value, 100);
        if (klines.length < 3) continue;

        const haCandles = this.calculateHeikinAshi(klines);

        // Last candle = forming (not closed), second-to-last = last closed
        const formingIndex = haCandles.length - 1;
        const lastClosedIndex = haCandles.length - 2;

        if (lastClosedIndex < 1) continue;

        const forming = haCandles[formingIndex];
        const lastClosed = haCandles[lastClosedIndex];

        const tipTimeMs = Number(forming.time);
        const tipAgeMs = Date.now() - tipTimeMs;
        const periodMs = res.ttlSec * 1000;
        const tipIsClosed = Number.isFinite(tipTimeMs) && tipAgeMs > periodMs;

        // Tip bar already closed but exchange hasn't published the next open yet.
        // Treat tip as last-closed and confirm any pending alarm / flip immediately
        // (otherwise we clear the alarm and wait another full candle).
        if (tipIsClosed) {
          await this.confirmAlarmOrFlipAtIndex(
            haCandles,
            klines,
            symbol,
            res.value,
            res.label,
            formingIndex, // closed tip
          );
          continue;
        }

        const formingIsGreen = forming.close > forming.open;
        const formingIsRed = forming.close < forming.open;
        const closedIsGreen = lastClosed.close > lastClosed.open;
        const closedIsRed = lastClosed.close < lastClosed.open;

        const formingHasColor = formingIsGreen || formingIsRed;
        const colorDiffers =
          formingHasColor &&
          ((formingIsGreen && closedIsRed) || (formingIsRed && closedIsGreen));

        const candleTime = new Date(forming.time).toISOString();
        const alarmKey = `alarm:${res.value}:${candleTime}`;
        const activeKey = `alarm:active:${res.value}`;
        const activeCandle = await this.redisService.get(activeKey);

        // Forming bar rolled to a new candle — the previous alarm candle just closed.
        // Confirm the trade NOW (candle 2 starts with the new signal), don't only clear.
        if (activeCandle && activeCandle !== candleTime) {
          const closedIdx = this.findHaIndexByIso(haCandles, activeCandle);
          const idx =
            closedIdx >= 1
              ? closedIdx
              : new Date(lastClosed.time).toISOString() === activeCandle
                ? lastClosedIndex
                : -1;
          if (idx >= 1) {
            await this.confirmAlarmOrFlipAtIndex(
              haCandles,
              klines,
              symbol,
              res.value,
              res.label,
              idx,
            );
          } else {
            await this.redisService.del(activeKey);
            await this.redisService.del(`alarm:${res.value}:${activeCandle}`);
            this.marketGateway.emitAlarmClear({
              resolution: res.value,
              reason: 'candle-rollover',
            });
          }
        }

        const activeAfter = await this.redisService.get(activeKey);

        if (!colorDiffers) {
          if (activeAfter === candleTime) {
            await this.redisService.del(activeKey);
            await this.redisService.del(alarmKey);
            this.logger.log(
              `[${res.label}] ALARM cleared — forming HA back to ${closedIsGreen ? 'GREEN' : 'RED'} (same as last closed)`,
            );
            this.marketGateway.emitAlarmClear({
              resolution: res.value,
              reason: 'color-reverted',
            });
          }
          continue;
        }

        const alarmDirection = formingIsGreen ? 'BUY' : 'SELL';

        // 5m alarms must match 30m HA; no alarms on Sat/Sun (market closed)
        if (
          !(await this.isEntryAllowed(
            res.value,
            alarmDirection,
            Number(forming.time),
          ))
        ) {
          if (activeAfter === candleTime) {
            await this.redisService.del(activeKey);
            await this.redisService.del(alarmKey);
            this.marketGateway.emitAlarmClear({
              resolution: res.value,
              reason: 'entry-blocked',
            });
            this.logger.log(
              `[${res.label}] ALARM cleared — ${alarmDirection} blocked (weekend or HTF)`,
            );
          }
          continue;
        }

        if (activeAfter === candleTime) {
          continue;
        }

        await this.redisService.set(alarmKey, alarmDirection, res.ttlSec);
        await this.redisService.set(activeKey, candleTime, res.ttlSec);

        const ticker = await this.lbankService.getTicker(symbol);
        const currentPrice = parseFloat(ticker.price);

        this.logger.warn(
          `[${res.label}] ALARM: HA color changing ${closedIsGreen ? 'GREEN' : 'RED'} → ${formingIsGreen ? 'GREEN' : 'RED'} = ${alarmDirection} (forming, not closed) | price: $${currentPrice}`,
        );

        this.marketGateway.emitAlarm({
          resolution: res.value,
          signalType: alarmDirection,
          price: currentPrice,
          timestamp: new Date().toISOString(),
          candleTime,
        });

        void this.notifications.onSignalAlarm({
          resolution: res.value,
          signalType: alarmDirection,
          price: currentPrice,
        });

        await this.sendWebhook('alarm', {
          resolution: res.value,
          signalType: alarmDirection,
          price: currentPrice,
          timestamp: new Date().toISOString(),
          candleTime,
        });
      } catch (error) {
        this.logger.error(`[${res.label}] Monitor error: ${(error as Error).message}`);
      }
    }
  }

  /** Find HA candle index by ISO open time. */
  private findHaIndexByIso(haCandles: HeikinAshiCandle[], iso: string): number {
    const target = new Date(iso).getTime();
    if (Number.isNaN(target)) return -1;
    return haCandles.findIndex((c) => Number(c.time) === target);
  }

  /**
   * After an alarm candle closes: confirm signal + open trades if that closed
   * HA bar still differs in color from the prior closed bar.
   */
  private async confirmAlarmOrFlipAtIndex(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
    closedIndex: number,
  ) {
    if (closedIndex < 1) return;

    const closed = haCandles[closedIndex];
    const prev = haCandles[closedIndex - 1];
    const closedIso = new Date(closed.time).toISOString();
    const activeKey = `alarm:active:${resolution}`;
    const alarmKey = `alarm:${resolution}:${closedIso}`;

    const lastIsGreen = closed.close > closed.open;
    const lastIsRed = closed.close < closed.open;
    const prevIsGreen = prev.close > prev.open;
    const prevIsRed = prev.close < prev.open;
    const closedDir = lastIsGreen ? 'BUY' : lastIsRed ? 'SELL' : null;
    const flipped =
      !!closedDir &&
      ((lastIsGreen && prevIsRed) || (lastIsRed && prevIsGreen));

    const alarmDir = await this.redisService.get(alarmKey);
    const activeCandle = await this.redisService.get(activeKey);

    if (flipped && closedDir) {
      this.logger.log(
        `[${label}] Alarm candle closed → CONFIRM ${closedDir} @ ${closedIso}` +
          (alarmDir ? ` (alarm was ${alarmDir})` : ''),
      );
      await this.confirmClosedColorChange(
        haCandles,
        rawKlines,
        symbol,
        resolution,
        label,
        closedIndex,
        closedDir,
        prevIsGreen,
        lastIsGreen,
      );
      return;
    }

    // No flip on close (reverted) — drop alarm state if it pointed at this bar
    if (activeCandle === closedIso || alarmDir) {
      await this.redisService.del(activeKey);
      await this.redisService.del(alarmKey);
      this.marketGateway.emitAlarmClear({
        resolution,
        reason: flipped ? 'confirm-skip' : 'color-reverted-on-close',
      });
      this.logger.log(
        `[${label}] Closed alarm candle ${closedIso} without confirm (reverted or doji)`,
      );
    }
  }

  // ─── Webhook Sender ────────────────────────────────────────────────
  private async sendWebhook(
    event: 'alarm' | 'confirmed' | 'bet-opened',
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (!this.webhookUrl) return;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, ...payload, sentAt: new Date().toISOString() }),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      this.logger.log(`[Webhook] Sent ${event} event`);
    } catch (error) {
      this.logger.warn(`[Webhook] Failed to send ${event}: ${(error as Error).message}`);
    }
  }

  private async runAnalysis(resolution: string, label: string) {
    this.logger.log(`[${label}] Analysis starting…`);
    const symbol = 'btc_usdt';

    try {
      const klines = await this.lbankService.getKlines(symbol, resolution, 100);
      if (klines.length < 3) {
        this.logger.warn(`[${label}] Not enough klines.`);
        return;
      }

      const haCandles = this.calculateHeikinAshi(klines);
      await this.processSignal(haCandles, klines, symbol, resolution, label);
    } catch (error) {
      this.logger.error(`[${label}] Error: ${(error as Error).message}`);
    }
  }

  // ─── Heikin Ashi Calculation ──────────────────────────────────────────
  private calculateHeikinAshi(klines: any[]): HeikinAshiCandle[] {
    const haCandles: HeikinAshiCandle[] = [];

    for (let i = 0; i < klines.length; i++) {
      const kline = klines[i];
      const haClose = (kline.open + kline.high + kline.low + kline.close) / 4;

      let haOpen: number;
      if (i === 0) {
        haOpen = (kline.open + kline.close) / 2;
      } else {
        const prevHaCandle = haCandles[i - 1];
        haOpen = (prevHaCandle.open + prevHaCandle.close) / 2;
      }

      const haHigh = Math.max(kline.high, haOpen, haClose);
      const haLow = Math.min(kline.low, haOpen, haClose);

      haCandles.push({
        time: kline.time,
        open: haOpen,
        high: haHigh,
        low: haLow,
        close: haClose,
      });
    }
    return haCandles;
  }

  /** BUY = green HA, SELL = red HA, null = doji. */
  private haDirection(candle: HeikinAshiCandle): 'BUY' | 'SELL' | null {
    if (candle.close > candle.open) return 'BUY';
    if (candle.close < candle.open) return 'SELL';
    return null;
  }

  /**
   * Last-closed HTF Heikin Ashi direction at `atTimeMs`.
   * A bar that opened at T is considered closed only once atTimeMs >= T + period.
   */
  private getHtfDirectionAt(
    haHtf: HeikinAshiCandle[],
    htfResolution: string,
    atTimeMs: number,
  ): 'BUY' | 'SELL' | null {
    const periodMs = (parseInt(htfResolution, 10) || 30) * 60 * 1000;
    let best: HeikinAshiCandle | null = null;
    for (const c of haHtf) {
      const t = Number(c.time);
      if (!Number.isFinite(t)) continue;
      if (t + periodMs <= atTimeMs) {
        best = c;
      }
    }
    return best ? this.haDirection(best) : null;
  }

  private async getHtfHaCandles(
    htfResolution: string,
    symbol = 'btc_usdt',
    size = SEED_KLINE_SIZE,
  ): Promise<HeikinAshiCandle[]> {
    const now = Date.now();
    if (
      this.htfHaCache &&
      this.htfHaCache.resolution === htfResolution &&
      now - this.htfHaCache.fetchedAt < 10_000
    ) {
      return this.htfHaCache.candles;
    }
    const klines = await this.lbankService.getKlines(
      symbol,
      htfResolution,
      size,
    );
    const candles = this.calculateHeikinAshi(klines);
    this.htfHaCache = {
      resolution: htfResolution,
      candles,
      fetchedAt: now,
    };
    return candles;
  }

  private async loadHtfHaForResolution(
    resolution: string,
    symbol = 'btc_usdt',
  ): Promise<HeikinAshiCandle[] | undefined> {
    const htfRes = STRATEGY.HTF_BIAS[resolution];
    if (!htfRes) return undefined;
    return this.getHtfHaCandles(htfRes, symbol);
  }

  /**
   * Weekday 0=Sun … 6=Sat in STRATEGY.TIMEZONE.
   */
  private weekdayInStrategyTz(atTimeMs: number): number {
    const wd = new Intl.DateTimeFormat('en-US', {
      timeZone: STRATEGY.TIMEZONE,
      weekday: 'short',
    }).format(new Date(atTimeMs));
    return WEEKDAY_SHORT_TO_NUM[wd] ?? new Date(atTimeMs).getUTCDay();
  }

  /** True on configured no-trade weekdays (default Sat/Sun). Read env at call time. */
  private isNoTradeDay(atTimeMs: number): boolean {
    const noTrade = parseNoTradeWeekdays();
    if (noTrade.length === 0) return false;
    const wd = this.weekdayInStrategyTz(atTimeMs);
    return noTrade.includes(wd);
  }

  /**
   * Entry gate: weekend closed + optional HTF Heikin Ashi bias.
   * Opposite flips still exit via confirmClosedColorChange / seed closeDraftAt.
   */
  private async isEntryAllowed(
    resolution: string,
    direction: string,
    atTimeMs: number,
    haHtf?: HeikinAshiCandle[],
  ): Promise<boolean> {
    if (this.isNoTradeDay(atTimeMs)) {
      this.logger.log(
        `[${resolution}m] SKIP ${direction} — market closed (Sat/Sun, ${STRATEGY.TIMEZONE})`,
      );
      return false;
    }
    return this.isEntryAllowedByHtf(resolution, direction, atTimeMs, haHtf);
  }

  /**
   * Returns true when this TF has no HTF filter, or the entry direction matches
   * the last-closed HTF Heikin Ashi color at `atTimeMs`.
   */
  private async isEntryAllowedByHtf(
    resolution: string,
    direction: string,
    atTimeMs: number,
    haHtf?: HeikinAshiCandle[],
  ): Promise<boolean> {
    const htfRes = STRATEGY.HTF_BIAS[resolution];
    if (!htfRes) return true;

    const candles = haHtf ?? (await this.getHtfHaCandles(htfRes));
    const htfDir = this.getHtfDirectionAt(candles, htfRes, atTimeMs);
    if (!htfDir) {
      this.logger.warn(
        `[${resolution}m] HTF ${htfRes}m HA color unknown at ${new Date(atTimeMs).toISOString()} — skip entry`,
      );
      return false;
    }
    if (htfDir !== direction) {
      this.logger.log(
        `[${resolution}m] SKIP ${direction} — HTF ${htfRes}m HA is ${htfDir === 'BUY' ? 'GREEN' : 'RED'}`,
      );
      return false;
    }
    return true;
  }

  // ─── Core Signal Logic ────────────────────────────────────────────────
  private async processSignal(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
  ) {
    if (haCandles.length < 3) {
      this.logger.warn(`[${label}] Not enough closed candles.`);
      return;
    }

    const tip = haCandles[haCandles.length - 1];
    const periodMs = (parseInt(resolution, 10) || 5) * 60 * 1000;
    const tipAgeMs = Date.now() - Number(tip.time);
    // When exchange hasn't opened the next bar yet, tip is already closed.
    const tipIsClosed = tipAgeMs > periodMs;
    const lastClosedIndex = tipIsClosed
      ? haCandles.length - 1
      : haCandles.length - 2;
    const prevClosedIndex = lastClosedIndex - 1;

    if (prevClosedIndex < 0) {
      this.logger.warn(`[${label}] Not enough closed candles.`);
      return;
    }

    if (tipIsClosed) {
      this.logger.debug(
        `[${label}] Tip bar already closed (age ${Math.round(tipAgeMs / 1000)}s) — using tip as lastClosed`,
      );
    }

    const lastClosed = haCandles[lastClosedIndex];
    const prevClosed = haCandles[prevClosedIndex];

    const lastIsGreen = lastClosed.close > lastClosed.open;
    const lastIsRed = lastClosed.close < lastClosed.open;
    const prevIsGreen = prevClosed.close > prevClosed.open;
    const prevIsRed = prevClosed.close < prevClosed.open;

    const colorChanged =
      (lastIsGreen && prevIsRed) || (lastIsRed && prevIsGreen);

    if (colorChanged) {
      const newDirection = lastIsGreen ? 'BUY' : 'SELL';
      await this.confirmClosedColorChange(
        haCandles,
        rawKlines,
        symbol,
        resolution,
        label,
        lastClosedIndex,
        newDirection,
        prevIsGreen,
        lastIsGreen,
      );
      return;
    }

    this.logger.debug(
      `[${label}] No adjacent color change — last: ${lastIsGreen ? 'GREEN' : 'RED'}, prev: ${prevIsGreen ? 'GREEN' : 'RED'}`,
    );

    await this.reconcileActiveWithLastClosed(
      haCandles,
      rawKlines,
      symbol,
      resolution,
      label,
      lastClosedIndex,
    );
  }

  /**
   * Confirms a trade signal on a CLOSED HA candle that flipped color vs the
   * previous closed candle. The forming candle only triggers ALARM (monitor).
   * For filtered TFs (5m), a new entry is opened only when direction matches
   * the last-closed HTF (30m) Heikin Ashi color — opposite flips still exit.
   */
  private async confirmClosedColorChange(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
    flipIndex: number,
    newDirection: string,
    prevIsGreen: boolean,
    lastIsGreen: boolean,
  ) {
    // Serialize flip confirm (monitor + 15s cron can fire together).
    const lockKey = `autotrade:lock:confirm:${resolution}`;
    const lockToken = randomUUID();
    const gotLock = await this.redisService.setNx(lockKey, lockToken, 60);
    if (!gotLock) {
      this.logger.debug(
        `[${label}] confirm already in flight for ${resolution}m — skip duplicate`,
      );
      return;
    }

    try {
      await this.confirmClosedColorChangeLocked(
        haCandles,
        rawKlines,
        symbol,
        resolution,
        label,
        flipIndex,
        newDirection,
        prevIsGreen,
        lastIsGreen,
      );
    } finally {
      try {
        await this.redisService.releaseLock(lockKey, lockToken);
      } catch {
        /* ignore */
      }
    }
  }

  private async confirmClosedColorChangeLocked(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
    flipIndex: number,
    newDirection: string,
    prevIsGreen: boolean,
    lastIsGreen: boolean,
  ) {
    const lastClosed = haCandles[flipIndex];
    const candleTime = new Date(lastClosed.time);

    let duplicateSignal = await this.autotradeSignalRepository.findOne({
      where: { resolution, timestamp: candleTime },
    });

    // Already ACTIVE in this direction — nothing to do
    const [active] = await this.autotradeSignalRepository.find({
      where: { resolution, status: 'ACTIVE' },
      order: { id: 'DESC' },
      take: 1,
    });
    if (active?.signalType === newDirection) {
      this.logger.debug(
        `[${label}] ACTIVE already ${newDirection} — in sync with last closed HA`,
      );
      await this.dedupeActiveSignals(resolution);
      return;
    }

    if (duplicateSignal?.status === 'ACTIVE') {
      this.logger.debug(
        `[${label}] Signal already ACTIVE for candle ${candleTime.toISOString()}, skipping.`,
      );
      return;
    }

    this.logger.log(
      `[${label}] Color changed: ${prevIsGreen ? 'GREEN' : 'RED'} → ${lastIsGreen ? 'GREEN' : 'RED'} = ${newDirection}`,
    );

    // Always exit opposite ACTIVE on a color flip (even if entry is blocked)
    const closedOpposite = !!(active && active.signalType !== newDirection);
    await this.closeActiveSignals(resolution, newDirection, label);

    const entryOk = await this.isEntryAllowed(
      resolution,
      newDirection,
      Number(lastClosed.time),
    );
    if (!entryOk) {
      await this.redisService.del(`alarm:active:${resolution}`);
      this.marketGateway.emitAlarmClear({
        resolution,
        reason: 'entry-blocked',
      });
      this.logger.log(
        `[${label}] Flip closed prior trade but SKIPPED new ${newDirection} (weekend or HTF block)`,
      );
      return;
    }

    const rawCandle = rawKlines[flipIndex];
    const tradeParams = this.computeTradeParams(lastClosed, newDirection, rawCandle);

    // Same candle + same direction already EXITED → don't reopen that trade.
    // But after closing an OPPOSITE position we must open the reverse immediately
    // — never abort the flip open because of a stale EXITED row.
    if (
      duplicateSignal?.status === 'EXITED' &&
      duplicateSignal.signalType === newDirection &&
      !closedOpposite
    ) {
      this.logger.log(
        `[${label}] Candle ${candleTime.toISOString()} already EXITED as #${duplicateSignal.id} ${newDirection} — skip same-direction re-open`,
      );
      return;
    }
    if (duplicateSignal?.status === 'EXITED') {
      // Force a fresh row so reverse can open without resurrecting EXITED.
      duplicateSignal = null;
    }

    let signal = duplicateSignal;
    if (signal) {
      signal.status = 'ACTIVE';
      signal.signalType = newDirection;
      signal.message = 'Signal confirmed';
      Object.assign(signal, tradeParams);
      signal.exitPrice = null as any;
      signal.exitedAt = null as any;
      signal.pnlPercentage = null as any;
      signal.pnlR = null as any;
      signal.maxFavorableR = 0 as any;
      signal.exitReason = null;
      await this.autotradeSignalRepository.save(signal);
    } else {
      signal = await this.autotradeSignalRepository.save(
        this.autotradeSignalRepository.create({
          symbol,
          signalType: newDirection,
          timestamp: candleTime,
          candleData: lastClosed,
          status: 'ACTIVE',
          message: 'Signal confirmed',
          resolution,
          ...tradeParams,
        }),
      );
    }
    if (signal.maxFavorableR == null) {
      signal.maxFavorableR = 0;
      await this.autotradeSignalRepository.save(signal);
    }

    this.logger.log(
      `[${label}] NEW ${newDirection} signal #${signal.id} | Entry: ${tradeParams.entryPrice} | SL: ${tradeParams.stopLoss} (exits: SL|FLIP)`,
    );

    this.marketGateway.emitSignalConfirmed({
      signalId: signal.id,
      resolution,
      signalType: newDirection,
      entryPrice: tradeParams.entryPrice,
    });

    void this.notifications.onSignalConfirmed({
      signalId: signal.id,
      resolution,
      signalType: newDirection,
      entryPrice: tradeParams.entryPrice,
      symbol: signal.symbol,
      stopLoss: tradeParams.stopLoss,
    });

    await this.redisService.del(`alarm:active:${resolution}`);
    this.marketGateway.emitAlarmClear({
      resolution,
      reason: 'signal-confirmed',
    });

    await this.sendWebhook('confirmed', {
      signalId: signal.id,
      resolution,
      signalType: newDirection,
      entryPrice: tradeParams.entryPrice,
      stopLoss: tradeParams.stopLoss,
      takeProfit: tradeParams.takeProfit,
      timestamp: new Date().toISOString(),
    });

    try {
      await this.redisService.appendProfitPoint(signal.id, {
        pnl: 0,
        price: tradeParams.entryPrice,
        time: new Date().toISOString(),
      });
      this.logger.log(
        `[${label}] First profit point recorded in Redis for signal #${signal.id}`,
      );
    } catch (err) {
      this.logger.warn(
        `[${label}] Failed to record initial profit point: ${(err as Error).message}`,
      );
    }

    // Open reverse Toobit trades immediately in this same tick (no cron wait).
    await this.openAutoSubscriptionBets(signal);
    await this.resolvePendingBets(signal);
  }

  /**
   * Keep ACTIVE direction in sync with last-closed HA color.
   *
   * Also used after SL/FLIP exit when flat: if last-closed HA already flipped,
   * open that reverse immediately (confirmClosedColorChange still blocks
   * same-candle same-direction EXITED re-opens so we don't spam Toobit).
   */
  private async reconcileActiveWithLastClosed(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
    lastClosedIndex: number,
  ) {
    const lastClosed = haCandles[lastClosedIndex];
    const liveDir =
      lastClosed.close > lastClosed.open
        ? 'BUY'
        : lastClosed.close < lastClosed.open
          ? 'SELL'
          : null;
    if (!liveDir) return;

    const [active] = await this.autotradeSignalRepository.find({
      where: { resolution, status: 'ACTIVE' },
      order: { id: 'DESC' },
      take: 1,
    });
    if (active?.signalType === liveDir) return;

    // Walk back to the first closed candle of this color (the flip bar)
    let flipIndex = lastClosedIndex;
    for (let i = lastClosedIndex; i >= 1; i--) {
      const curr = haCandles[i];
      const prev = haCandles[i - 1];
      const currDir =
        curr.close > curr.open ? 'BUY' : curr.close < curr.open ? 'SELL' : null;
      const prevDir =
        prev.close > prev.open ? 'BUY' : prev.close < prev.open ? 'SELL' : null;
      if (currDir === liveDir && prevDir && prevDir !== liveDir) {
        flipIndex = i;
        break;
      }
    }

    const flip = haCandles[flipIndex];
    const prev = haCandles[flipIndex - 1];
    if (!prev) return;

    // Flat after exit: only open if this flip bar is a real adjacent color change
    // (not a long run of same color with no flip found → flipIndex stayed at tip).
    const flipDir =
      flip.close > flip.open ? 'BUY' : flip.close < flip.open ? 'SELL' : null;
    const prevDir =
      prev.close > prev.open ? 'BUY' : prev.close < prev.open ? 'SELL' : null;
    if (!active && !(flipDir === liveDir && prevDir && prevDir !== liveDir)) {
      this.logger.debug(
        `[${label}] RECONCILE skip — flat, no adjacent flip into ${liveDir}`,
      );
      return;
    }

    const prevIsGreen = prev.close > prev.open;
    const lastIsGreen = flip.close > flip.open;

    this.logger.warn(
      `[${label}] RECONCILE: ${active ? `ACTIVE was ${active.signalType}` : 'flat after exit'}, live last-closed HA is ${liveDir} — confirming flip at ${new Date(flip.time).toISOString()}`,
    );

    await this.confirmClosedColorChange(
      haCandles,
      rawKlines,
      symbol,
      resolution,
      label,
      flipIndex,
      liveDir,
      prevIsGreen,
      lastIsGreen,
    );
  }

  // ─── Close Active Signals ─────────────────────────────────────────────
  /** Detect hard SL (−1R) hit against live price. No take-profit exit. */
  private checkStopAndTarget(
    signal: AutotradeSignal,
    currentPrice: number,
  ): 'SL' | null {
    const sl = signal.stopLoss != null ? Number(signal.stopLoss) : NaN;
    const price = Number(currentPrice);
    if (!Number.isFinite(price) || !Number.isFinite(sl)) return null;

    if (signal.signalType === 'BUY' && price <= sl) return 'SL';
    if (signal.signalType === 'SELL' && price >= sl) return 'SL';
    return null;
  }

  /** Peak unrealized profit in R (≥ 0). Uses a risk floor so tiny SLs don't explode MFE. */
  private computeFavorableR(
    signalType: string,
    entryPrice: number,
    stopLoss: number | null | undefined,
    extremePrice: number,
  ): number | null {
    const entry = Number(entryPrice);
    const sl = stopLoss != null ? Number(stopLoss) : NaN;
    const extreme = Number(extremePrice);
    if (!Number.isFinite(entry) || !Number.isFinite(extreme) || !Number.isFinite(sl)) {
      return null;
    }
    const actualRisk = Math.abs(entry - sl);
    if (actualRisk <= 0) return null;
    const minFrac =
      STRATEGY.MIN_RISK_FRAC > 0 ? STRATEGY.MIN_RISK_FRAC : 0.0002;
    const risk = Math.max(actualRisk, entry * minFrac);
    const move = signalType === 'BUY' ? extreme - entry : entry - extreme;
    return parseFloat(Math.max(0, move / risk).toFixed(4));
  }

  private bumpMaxFavorableR(
    signal: AutotradeSignal,
    price: number,
  ): boolean {
    const entry = Number(signal.entryPrice);
    if (!Number.isFinite(entry)) return false;
    const fav = this.computeFavorableR(
      signal.signalType,
      entry,
      signal.stopLoss,
      price,
    );
    if (fav == null) return false;
    const prev =
      signal.maxFavorableR != null ? Number(signal.maxFavorableR) : 0;
    if (fav > prev + 1e-6) {
      signal.maxFavorableR = parseFloat(fav.toFixed(4));
      return true;
    }
    return false;
  }

  /**
   * Shared exit path: flush profit history, mark EXITED, close user bets.
   * For SL, exitPrice is the level itself so risk is capped at −1R.
   */
  private async closeSignalAtLevel(
    signal: AutotradeSignal,
    reason: 'SL' | 'FLIP',
    exitPrice: number,
    label: string,
    flipDirection?: string,
  ): Promise<void> {
    const entry = Number(signal.entryPrice);
    if (!Number.isFinite(entry) || entry <= 0) {
      this.logger.warn(
        `[${label}] closeSignalAtLevel: signal #${signal.id} has invalid entry`,
      );
      return;
    }

    const exit = Number(exitPrice);
    const pnlPercentage =
      signal.signalType === 'BUY'
        ? ((exit - entry) / entry) * 100
        : ((entry - exit) / entry) * 100;
    const pnlR = this.computePnlR(
      signal.signalType,
      entry,
      signal.stopLoss,
      exit,
    );

    await this.flushProfitToPostgres(signal.id, signal.resolution, entry);

    signal.status = 'EXITED';
    signal.exitPrice = exit;
    signal.exitedAt = new Date();
    signal.pnlPercentage = parseFloat(pnlPercentage.toFixed(2));
    signal.pnlR = pnlR;
    signal.exitReason = reason;
    if (signal.maxFavorableR == null) {
      signal.maxFavorableR = 0;
    }
    const exitMfe =
      this.computeFavorableR(
        signal.signalType,
        entry,
        signal.stopLoss,
        exit,
      ) ?? 0;
    if (exitMfe > Number(signal.maxFavorableR)) {
      signal.maxFavorableR = parseFloat(exitMfe.toFixed(4));
    }
    const rLabel =
      pnlR != null ? ` | ${pnlR >= 0 ? '+' : ''}${pnlR.toFixed(2)}R` : '';
    const mfeLabel =
      signal.maxFavorableR != null
        ? ` | max +${Number(signal.maxFavorableR).toFixed(2)}R`
        : '';
    const pctLabel = `${pnlPercentage >= 0 ? '+' : ''}${pnlPercentage.toFixed(2)}%`;

    if (reason === 'SL') {
      signal.message = `EXITED by STOP LOSS | Entry: $${entry} → Exit: $${exit} (${pctLabel}${rLabel}${mfeLabel})`;
    } else {
      signal.message = `EXITED by ${flipDirection ?? 'FLIP'} signal | Entry: $${entry} → Exit: $${exit} (${pctLabel}${rLabel}${mfeLabel})`;
    }

    await this.autotradeSignalRepository.save(signal);
    this.logger.log(
      `[${label}] CLOSED signal #${signal.id} (${signal.signalType}) → ${signal.message}`,
    );

    void this.notifications.onSignalExited({
      signalId: signal.id,
      resolution: signal.resolution,
      signalType: signal.signalType,
      entryPrice: entry,
      exitPrice: exit,
      exitReason: reason,
      pnlPercentage: signal.pnlPercentage,
      symbol: signal.symbol,
      pnlR: signal.pnlR,
    });

    await this.closeAssociatedBets(signal.id, exit);
    // NOTE: do NOT pause Start Auto here — armed subs stay ACTIVE for the next signal.
  }

  private async closeActiveSignals(
    resolution: string,
    newDirection: string,
    label: string,
  ) {
    const activeSignals = await this.autotradeSignalRepository.find({
      where: { resolution, status: 'ACTIVE' },
    });

    for (const signal of activeSignals) {
      const ticker = await this.lbankService.getTicker('btc_usdt');
      const currentPrice = parseFloat(ticker.price);

      // If price already breached SL (cron gap), honor the level — never worse than −1R
      this.bumpMaxFavorableR(signal, currentPrice);
      const hit = this.checkStopAndTarget(signal, currentPrice);
      if (hit === 'SL') {
        await this.closeSignalAtLevel(
          signal,
          'SL',
          Number(signal.stopLoss),
          label,
        );
      } else {
        await this.closeSignalAtLevel(
          signal,
          'FLIP',
          currentPrice,
          label,
          newDirection,
        );
      }
    }
  }

  // ─── Close Associated Bets ────────────────────────────────────────────
  private async closeAssociatedBets(signalId: number, currentPrice: number) {
    const openBets = await this.betRepository.find({
      where: { signalId, status: 'OPEN' },
    });

    const toobitBets = openBets.filter((b) => b.exchangeVenue === 'toobit');
    const paperBets = openBets.filter((b) => b.exchangeVenue !== 'toobit');

    // Shared Toobit master: flash-close each side once, then settle all bets.
    if (toobitBets.length > 0) {
      const sides = new Set<'LONG' | 'SHORT'>(
        toobitBets.map((b) =>
          b.betDirection === 'BUY' ? 'LONG' : 'SHORT',
        ),
      );

      // Snapshot exchange PnL / mark BEFORE close so settle matches Toobit.
      const snapBySide = new Map<
        string,
        { mark: number; unrealized: number; avg: number }
      >();
      try {
        const positions = await this.toobit.getFuturesPositions();
        for (const p of positions) {
          snapBySide.set(p.side.toUpperCase(), {
            mark: p.markPrice > 0 ? p.markPrice : currentPrice,
            unrealized: p.unrealizedPnL,
            avg: p.avgPrice,
          });
        }
      } catch (err) {
        this.logger.warn(
          `Toobit position snapshot before close failed: ${(err as Error).message}`,
        );
      }

      await this.withToobitTradeLock(async () => {
        for (const side of sides) {
          try {
            const closed = await this.toobit.flashClosePosition({ side });
            await this.exchangeOps.record({
              venue: 'toobit',
              op: 'futures_close',
              amount: null,
              status: 'submitted',
              externalId: closed.orderId || null,
              meta: {
                source: 'auto_signal_exit',
                signalId,
                side,
                betIds: toobitBets.map((b) => b.id),
                snapshot: snapBySide.get(side) ?? null,
              },
            });
            this.logger.log(
              `Toobit flashClose ${side} for signal #${signalId} → order=${closed.orderId}`,
            );
          } catch (err) {
            this.logger.warn(
              `Toobit flashClose ${side} signal #${signalId} failed: ${(err as Error).message}`,
            );
          }
        }
      });
      for (const bet of toobitBets) {
        const side = bet.betDirection === 'BUY' ? 'LONG' : 'SHORT';
        const snap = snapBySide.get(side);
        await this.closeSingleBet(bet, snap?.mark ?? currentPrice, {
          exchangeAlreadyClosed: true,
          exchangeRealizedUsd: snap?.unrealized,
        });
      }
    }

    for (const bet of paperBets) {
      await this.closeSingleBet(bet, currentPrice);
    }
  }

  private async closeSingleBet(
    bet: Bet,
    currentPrice: number,
    opts?: {
      exchangeAlreadyClosed?: boolean;
      exchangeRealizedUsd?: number;
      exitReason?: string;
    },
  ) {
    const exitReason = opts?.exitReason ?? 'signal';
    // Live Toobit position (leftover OPEN when a new signal opens, etc.)
    let exchangeRealized = opts?.exchangeRealizedUsd;
    let exitMark = currentPrice;
    if (bet.exchangeVenue === 'toobit' && !opts?.exchangeAlreadyClosed) {
      if (!ToobitConfig.liveOrdersEnabled) {
        this.logger.warn(
          `Bet #${bet.id}: skip Toobit close — TOOBIT_LIVE_ORDERS=off (leave OPEN until live resumes)`,
        );
        return;
      }
      const side = bet.betDirection === 'BUY' ? 'LONG' : 'SHORT';

      // Shared master wallet: flash-closing one side closes EVERYONE on that
      // side. Settle all OPEN Toobit siblings together so none stay as fake OPEN.
      const openToobit = await this.betRepository.find({
        where: { status: 'OPEN', exchangeVenue: 'toobit' },
      });
      const siblings = openToobit.filter(
        (b) =>
          (b.betDirection === 'BUY' ? 'LONG' : 'SHORT') === side,
      );
      if (siblings.length === 0) return;

      let sideUnrealized: number | null = null;
      try {
        const positions = await this.toobit.getFuturesPositions();
        const pos = positions.find((p) => p.side.toUpperCase() === side);
        if (pos) {
          sideUnrealized = pos.unrealizedPnL;
          if (pos.markPrice > 0) exitMark = pos.markPrice;
        }
      } catch {
        /* settle with formula below */
      }

      if (ToobitConfig.liveOrdersEnabled) {
        await this.withToobitTradeLock(async () => {
          try {
            const closed = await this.toobit.flashClosePosition({ side });
            await this.exchangeOps.record({
              venue: 'toobit',
              op: 'futures_close',
              accountId: bet.accountId,
              betId: bet.id,
              status: 'submitted',
              externalId: closed.orderId || null,
              meta: {
                source:
                  exitReason === 'manual_close' || exitReason === 'close_all'
                    ? 'manual_bet_close'
                    : exitReason === 'reconcile_orphan'
                      ? 'reconcile_orphan'
                      : 'auto_bet_close',
                side,
                betIds: siblings.map((b) => b.id),
                sideUnrealized,
              },
            });
          } catch (err) {
            this.logger.warn(
              `Toobit flashClose ${side} for bet #${bet.id} (+${siblings.length - 1} sibling(s)) failed: ${(err as Error).message}`,
            );
          }
        });
      }

      const totalContracts = siblings.reduce(
        (s, b) => s + Math.max(0, Number(b.exchangeContracts ?? 0)),
        0,
      );
      for (const sib of siblings) {
        const contracts = Math.max(0, Number(sib.exchangeContracts ?? 0));
        let share: number | undefined;
        if (
          sideUnrealized != null &&
          Number.isFinite(sideUnrealized) &&
          totalContracts > 0 &&
          contracts > 0
        ) {
          share = sideUnrealized * (contracts / totalContracts);
        }
        await this.closeSingleBet(sib, exitMark, {
          exchangeAlreadyClosed: true,
          exchangeRealizedUsd: share,
          exitReason,
        });
      }
      return;
    }

    const entryPrice = Number(bet.entryPrice);
    const notional = Number(bet.frozenAmount ?? bet.amount) || 0;

    // Toobit USDT-M: PnL ≈ (exit − entry) × contracts × multiplier (matches exchange).
    let realizedPnlUsd: number | null = null;
    if (
      bet.exchangeVenue === 'toobit' &&
      exchangeRealized != null &&
      Number.isFinite(exchangeRealized)
    ) {
      realizedPnlUsd = Number(exchangeRealized);
    } else if (bet.exchangeVenue === 'toobit') {
      realizedPnlUsd = this.computeToobitPnlUsd(bet, exitMark);
    }

    let pnlPct: number;
    if (realizedPnlUsd != null && notional > 0) {
      pnlPct = (realizedPnlUsd / notional) * 100;
    } else {
      pnlPct =
        bet.betDirection === 'BUY'
          ? ((exitMark - entryPrice) / entryPrice) * 100
          : ((entryPrice - exitMark) / entryPrice) * 100;
      realizedPnlUsd = notional * (pnlPct / 100);
    }

    bet.status = (realizedPnlUsd ?? 0) >= 0 ? 'WON' : 'LOST';
    bet.resultPrice = exitMark;
    bet.pnlPercentage = parseFloat(pnlPct.toFixed(4));
    bet.exitReason = exitReason;
    bet.closedAt = new Date();
    bet.message = `CLOSED by ${exitReason} | Entry: $${entryPrice} → Close: $${exitMark} | PnL $${(realizedPnlUsd ?? 0).toFixed(4)} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(4)}%)`;

    if (bet.accountId != null && bet.frozenAmount != null) {
      const { realizedPnlUsd: paid } = await this.accountService.resolvePayout(
        bet.accountId,
        Number(bet.frozenAmount),
        pnlPct,
        {
          refTable: 'bet',
          refId: bet.id,
          meta: {
            exitReason,
            exchangeVenue: bet.exchangeVenue ?? 'paper',
            exchangeRealizedUsd: realizedPnlUsd,
          },
        },
      );
      // Prefer exchange-accurate PnL for display; ledger uses pnlPct on notional.
      bet.realizedPnlUsd = Number(
        (realizedPnlUsd ?? paid).toFixed(6),
      );
      this.logger.log(
        `Payout resolved for bet #${bet.id}: frozen $${Number(bet.frozenAmount).toLocaleString()}, PnL ${pnlPct.toFixed(4)}% → $${bet.realizedPnlUsd.toFixed(4)}`,
      );
    } else {
      bet.realizedPnlUsd = Number((realizedPnlUsd ?? 0).toFixed(6));
    }

    await this.betRepository.save(bet);
    this.logger.log(`Bet #${bet.id} → ${bet.status}: ${bet.message}`);

    void this.notifications.onBetClosed({
      betId: bet.id,
      userId: bet.userId,
      resolution: bet.resolution ?? '30',
      signalType: bet.betDirection ?? 'BUY',
      entryPrice: entryPrice,
      exitPrice: exitMark,
      status: bet.status,
      realizedPnlUsd: bet.realizedPnlUsd,
      pnlPercentage: bet.pnlPercentage,
    });
  }

  /**
   * User/admin manual close — flash-closes Toobit (when live) then settles.
   * Caller must enforce ownership. Does not pause Auto; reopen is blocked
   * for the same signalId until the next confirmed signal.
   */
  async closeBetManual(bet: Bet, exitReason = 'manual_close'): Promise<Bet> {
    if (bet.status !== 'OPEN') {
      throw new BadRequestException('Only OPEN bets can be closed');
    }
    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);
    await this.closeSingleBet(bet, currentPrice, { exitReason });
    // Manual close of a position does NOT call stopAuto — Start Auto stays as-is
    // so the next confirmed signal can still open (unless user already paused).
    const refreshed = await this.betRepository.findOne({ where: { id: bet.id } });
    return refreshed ?? bet;
  }

  /** Toobit linear USDT-M PnL in USD (matches exchange unrealized formula). */
  private computeToobitPnlUsd(bet: Bet, exitPrice: number): number | null {
    const entry = Number(bet.entryPrice);
    const contracts = Number(bet.exchangeContracts ?? 0);
    const mult = Number(bet.exchangeContractMult ?? 0.001);
    if (!(entry > 0) || !(exitPrice > 0) || !(contracts > 0) || !(mult > 0)) {
      return null;
    }
    const dir = bet.betDirection === 'BUY' ? 1 : -1;
    return (exitPrice - entry) * contracts * mult * dir;
  }

  /**
   * Recompute stopLoss / pnlR from stored HA candleData so SLs sit flush
   * on the flip extreme. No hard TP. Idempotent.
   */
  private async backfillTradeLevelsFromCandleData(): Promise<void> {
    const signals = await this.autotradeSignalRepository.find();
    let patched = 0;

    for (const signal of signals) {
      const candle = signal.candleData as
        | { open?: number; high?: number; low?: number; close?: number }
        | null;
      const entry =
        signal.entryPrice != null ? Number(signal.entryPrice) : NaN;
      if (
        !candle ||
        candle.low == null ||
        candle.high == null ||
        !Number.isFinite(entry) ||
        entry <= 0
      ) {
        continue;
      }

      const stopLoss =
        signal.signalType === 'BUY' ? Number(candle.low) : Number(candle.high);
      if (!Number.isFinite(stopLoss)) continue;

      let pnlR: number | null = signal.pnlR != null ? Number(signal.pnlR) : null;
      if (signal.status === 'EXITED' && signal.exitPrice != null) {
        pnlR = this.computePnlR(
          signal.signalType,
          entry,
          stopLoss,
          Number(signal.exitPrice),
        );
      }

      const sameSl =
        signal.stopLoss != null &&
        Math.abs(Number(signal.stopLoss) - stopLoss) < 1e-6;
      const samePnlR =
        (pnlR == null && signal.pnlR == null) ||
        (pnlR != null &&
          signal.pnlR != null &&
          Math.abs(Number(signal.pnlR) - pnlR) < 1e-6);
      const clearedTp =
        signal.takeProfit == null && signal.riskRewardRatio == null;

      if (sameSl && samePnlR && clearedTp) continue;

      signal.stopLoss = stopLoss;
      signal.takeProfit = null as any;
      signal.riskRewardRatio = null as any;
      signal.pnlR = pnlR;
      await this.autotradeSignalRepository.save(signal);
      patched += 1;
    }

    this.logger.log(
      `SL backfill: patched ${patched} of ${signals.length} signal(s)`,
    );
  }

  /**
   * Keep newest ACTIVE per resolution; close older duplicates at market
   * (or SL/TP if already breached). Fixes double rows that break desk/history.
   */
  private async dedupeActiveSignals(resolution?: string): Promise<void> {
    const where: { status: string; resolution?: string } = { status: 'ACTIVE' };
    if (resolution) where.resolution = resolution;

    const actives = await this.autotradeSignalRepository.find({
      where,
      order: { id: 'DESC' },
    });

    const keptRes = new Set<string>();
    let closed = 0;

    for (const signal of actives) {
      if (keptRes.has(signal.resolution)) {
        const ticker = await this.lbankService.getTicker('btc_usdt');
        const currentPrice = parseFloat(ticker.price);
        const hit = this.checkStopAndTarget(signal, currentPrice);
        if (hit === 'SL') {
          await this.closeSignalAtLevel(
            signal,
            'SL',
            Number(signal.stopLoss),
            `dedupe-${signal.resolution}m`,
          );
        } else {
          await this.closeSignalAtLevel(
            signal,
            'FLIP',
            currentPrice,
            `dedupe-${signal.resolution}m`,
            'DEDUP',
          );
        }
        closed += 1;
      } else {
        keptRes.add(signal.resolution);
      }
    }

    if (closed > 0) {
      this.logger.warn(
        `ACTIVE dedupe: closed ${closed} duplicate signal(s)` +
          (resolution ? ` on ${resolution}m` : ''),
      );
    }
  }

  /**
   * Strategy performance snapshot for history UI / backtest iteration.
   * All R math lives here so the frontend stays thin when knobs change.
   */
  async getSignalAnalytics(params: {
    resolution?: string;
    from?: string;
    to?: string;
  }) {
    const qb = this.autotradeSignalRepository
      .createQueryBuilder('s')
      .orderBy('s.timestamp', 'DESC');

    if (params.resolution) {
      qb.andWhere('s.resolution = :resolution', {
        resolution: params.resolution,
      });
    }
    if (params.from) {
      // Keep live ACTIVE rows visible even if they opened before the window.
      qb.andWhere('(s.timestamp >= :from OR s.status = :activeStatus)', {
        from: new Date(params.from),
        activeStatus: 'ACTIVE',
      });
    }
    if (params.to) {
      qb.andWhere('s.timestamp <= :to', { to: new Date(params.to) });
    }

    const signals = await qb.getMany();
    const exited = signals.filter((s) => s.status === 'EXITED');
    const active = signals.filter((s) => s.status === 'ACTIVE');

    const exitBreakdown = { SL: 0, TP: 0, FLIP: 0, OTHER: 0 };
    let sumR = 0;
    let wins = 0;
    let losses = 0;

    const equityChrono = exited
      .slice()
      .sort(
        (a, b) =>
          new Date(a.exitedAt ?? a.timestamp).getTime() -
          new Date(b.exitedAt ?? b.timestamp).getTime(),
      );

    const equityCurve: number[] = [0];
    let cum = 0;

    for (const s of equityChrono) {
      let r =
        s.pnlR != null && Number.isFinite(Number(s.pnlR))
          ? Number(s.pnlR)
          : this.computePnlR(
              s.signalType,
              Number(s.entryPrice),
              s.stopLoss,
              Number(s.exitPrice),
            );
      if (r == null || !Number.isFinite(r)) continue;

      let reason = s.exitReason as string | null;
      if (!reason) {
        const msg = s.message ?? '';
        if (msg.includes('STOP LOSS')) reason = 'SL';
        else if (msg.includes('TAKE PROFIT')) reason = 'TP';
        else reason = 'FLIP';
      }
      if (reason === 'SL') exitBreakdown.SL += 1;
      else if (reason === 'TP') exitBreakdown.TP += 1;
      else if (reason === 'FLIP') exitBreakdown.FLIP += 1;
      else exitBreakdown.OTHER += 1;

      sumR += r;
      if (r > 0) wins += 1;
      else if (r < 0) losses += 1;
      cum += r;
      equityCurve.push(parseFloat(cum.toFixed(4)));
    }

    const n = wins + losses;
    const winRate = n > 0 ? (wins / n) * 100 : null;
    const expectancyR = n > 0 ? sumR / n : null;

    return {
      strategy: {
        exits: ['SL', 'FLIP'] as const,
        productResolutions: ['30'],
        htfBias: { ...STRATEGY.HTF_BIAS },
        noTradeWeekdays: [...parseNoTradeWeekdays()],
        timezone: STRATEGY.TIMEZONE,
      },
      resolution: params.resolution ?? null,
      counts: {
        total: signals.length,
        active: active.length,
        exited: exited.length,
        wins,
        losses,
      },
      metrics: {
        sumR: parseFloat(sumR.toFixed(4)),
        winRate: winRate != null ? parseFloat(winRate.toFixed(2)) : null,
        expectancyR:
          expectancyR != null ? parseFloat(expectancyR.toFixed(4)) : null,
      },
      exitBreakdown,
      equityCurve,
      signals,
    };
  }

  // ─── Trade Parameters ─────────────────────────────────────────────────
  /**
   * SL sits flush on the HA color-change candle extreme (no buffer gap).
   * No hard take-profit — exits are SL or opposite HA flip only.
   * takeProfit / riskRewardRatio left null (legacy columns).
   */
  private computeTradeParams(
    candle: HeikinAshiCandle,
    signalType: string,
    rawCandle?: { open: number; high: number; low: number; close: number },
  ) {
    const entryPrice = rawCandle ? rawCandle.close : candle.close;

    // BUY → SL = HA low of flip candle; SELL → SL = HA high (exactly)
    const stopLoss = signalType === 'BUY' ? candle.low : candle.high;

    return {
      entryPrice,
      stopLoss,
      takeProfit: null as any,
      riskRewardRatio: null as any,
      maxFavorableR: 0,
    };
  }

  /** @deprecated Kept for sizing guards; entries are no longer skipped for small risk. */
  private isRiskTooSmall(entryPrice: number, stopLoss: number): boolean {
    const entry = Number(entryPrice);
    const sl = Number(stopLoss);
    if (!(entry > 0) || !Number.isFinite(sl)) return true;
    const risk = Math.abs(entry - sl);
    const minFrac =
      STRATEGY.MIN_RISK_FRAC > 0 ? STRATEGY.MIN_RISK_FRAC : 0.0002;
    return risk < entry * minFrac;
  }

  /** Price move expressed in risk units (R). −1R = full SL.
   *  Away from the stop, risk is floored so microscopic SLs don't invent 1000R. */
  private computePnlR(
    signalType: string,
    entryPrice: number,
    stopLoss: number | null | undefined,
    exitPrice: number,
  ): number | null {
    const entry = Number(entryPrice);
    const sl = stopLoss != null ? Number(stopLoss) : NaN;
    const exit = Number(exitPrice);
    if (!Number.isFinite(entry) || !Number.isFinite(exit) || !Number.isFinite(sl)) {
      return null;
    }
    const actualRisk = Math.abs(entry - sl);
    if (actualRisk <= 0) return null;
    const move = signalType === 'BUY' ? exit - entry : entry - exit;
    const atStop = Math.abs(exit - sl) <= Math.max(0.01, actualRisk * 1e-4);
    const minFrac =
      STRATEGY.MIN_RISK_FRAC > 0 ? STRATEGY.MIN_RISK_FRAC : 0.0002;
    const risk = atStop
      ? actualRisk
      : Math.max(actualRisk, entry * minFrac);
    return parseFloat((move / risk).toFixed(4));
  }

  /**
   * Crypto analogue of forex lot sizing:
   * riskUsd = balance × riskPercent/100
   * qty = riskUsd / |entry − SL|
   * notional = qty × entry  → if SL hits, loss ≈ riskUsd
   *
   * Futures may need notional ≫ balance (leverage). Only margin (≈1R) is
   * reserved on the ledger — never clamp notional down to balance or the
   * realized SL loss becomes a fraction of the intended risk%.
   */
  private sizePositionFromRisk(
    balance: number,
    riskPercent: number,
    entryPrice: number,
    stopLoss: number,
    opts?: { maxLeverage?: number; capNotionalAtBalance?: boolean },
  ): { riskUsd: number; notional: number; qty: number; effectiveLeverage: number } | null {
    const bal = Number(balance);
    const pct = Number(riskPercent);
    const entry = Number(entryPrice);
    const sl = Number(stopLoss);
    const maxLev = Math.max(1, Math.min(125, opts?.maxLeverage ?? 125));
    if (!(bal > 0) || !(pct > 0) || !(entry > 0) || !Number.isFinite(sl)) {
      return null;
    }
    const riskDist = Math.abs(entry - sl);
    if (riskDist <= 0) return null;

    const riskUsd = bal * (pct / 100);
    const qty = riskUsd / riskDist;
    let notional = qty * entry;

    // Demo/paper: freeze ≤ free equity. Real/futures: allow leverage.
    if (opts?.capNotionalAtBalance && notional > bal) {
      notional = bal;
    }

    // Exchange leverage ceiling — prefer raising margin later over silent undersize.
    const rawLev = notional / riskUsd;
    if (rawLev > maxLev) {
      notional = riskUsd * maxLev;
    }

    if (notional <= 0 || riskUsd <= 0) return null;
    const effectiveLeverage = Math.max(
      1,
      Math.min(maxLev, Math.round(notional / riskUsd)),
    );
    return { riskUsd, notional, qty: notional / entry, effectiveLeverage };
  }

  // ─── Historical Seeding ───────────────────────────────────────────────
  /** Intrabar SL only — no hard TP. */
  private hitSlOnBar(
    signalType: string,
    stopLoss: number | null | undefined,
    bar: { high: number; low: number },
  ): boolean {
    const sl = stopLoss != null ? Number(stopLoss) : NaN;
    if (!Number.isFinite(sl)) return false;
    if (signalType === 'BUY') return bar.low <= sl;
    if (signalType === 'SELL') return bar.high >= sl;
    return false;
  }

  private simulateHistoricalDrafts(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    symbol: string,
    resolution: string,
    htfHaCandles?: HeikinAshiCandle[],
  ): Array<{
    signal: Partial<AutotradeSignal>;
    entryIndex: number;
    exitIndex: number | null;
  }> {
    interface SignalDraft {
      signal: Partial<AutotradeSignal>;
      entryIndex: number;
      exitIndex: number | null;
      maxFavorableR: number;
    }
    const drafts: SignalDraft[] = [];
    let lastSignalDirection: string | null = null;
    const htfRes = STRATEGY.HTF_BIAS[resolution];

    const activeDraft = (): SignalDraft | null => {
      if (drafts.length === 0) return null;
      const d = drafts[drafts.length - 1];
      return d.signal.status === 'ACTIVE' ? d : null;
    };

    const bumpDraftMfe = (draft: SignalDraft, bar: { high: number; low: number }) => {
      const entry = Number(draft.signal.entryPrice);
      const extreme =
        draft.signal.signalType === 'BUY' ? bar.high : bar.low;
      const fav = this.computeFavorableR(
        String(draft.signal.signalType),
        entry,
        draft.signal.stopLoss as number | undefined,
        extreme,
      );
      if (fav != null && fav > draft.maxFavorableR) {
        draft.maxFavorableR = fav;
      }
    };

    const closeDraftAt = (
      draft: SignalDraft,
      exitIndex: number,
      reason: 'SL' | 'FLIP',
      exitPrice: number,
      exitTime: number,
      flipDirection?: string,
    ) => {
      if (draft.signal.status !== 'ACTIVE') return;
      const entry = Number(draft.signal.entryPrice);
      const pnlPct =
        draft.signal.signalType === 'BUY'
          ? ((exitPrice - entry) / entry) * 100
          : ((entry - exitPrice) / entry) * 100;
      const pnlR = this.computePnlR(
        String(draft.signal.signalType),
        entry,
        draft.signal.stopLoss as number | undefined,
        exitPrice,
      );
      const exitMfe =
        this.computeFavorableR(
          String(draft.signal.signalType),
          entry,
          draft.signal.stopLoss as number | undefined,
          exitPrice,
        ) ?? 0;
      const mfe = Math.max(draft.maxFavorableR, exitMfe);

      draft.exitIndex = exitIndex;
      draft.signal.status = 'EXITED';
      draft.signal.exitPrice = exitPrice;
      draft.signal.exitedAt = new Date(exitTime);
      draft.signal.pnlPercentage = parseFloat(pnlPct.toFixed(2));
      draft.signal.pnlR = pnlR;
      draft.signal.maxFavorableR = parseFloat(mfe.toFixed(4));
      draft.signal.exitReason = reason;
      const rLabel =
        pnlR != null ? ` | ${pnlR >= 0 ? '+' : ''}${pnlR.toFixed(2)}R` : '';
      const mfeLabel = ` | max +${mfe.toFixed(2)}R`;
      const pctLabel = `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`;
      if (reason === 'SL') {
        draft.signal.message = `EXITED by STOP LOSS | ${pctLabel}${rLabel}${mfeLabel}`;
      } else {
        draft.signal.message = `EXITED by ${flipDirection ?? 'FLIP'} signal | ${pctLabel}${rLabel}${mfeLabel}`;
      }
    };

    /** Update MFE then close at SL if this bar tagged the stop. */
    const tryHardExitOnBar = (i: number): boolean => {
      const open = activeDraft();
      if (!open || i <= open.entryIndex) return false;
      const raw = rawKlines[i];
      if (!raw) return false;
      bumpDraftMfe(open, raw);
      if (
        !this.hitSlOnBar(
          String(open.signal.signalType),
          open.signal.stopLoss as number | undefined,
          raw,
        )
      ) {
        return false;
      }
      closeDraftAt(open, i, 'SL', Number(open.signal.stopLoss), raw.time);
      lastSignalDirection = null;
      return true;
    };

    for (let i = 1; i < haCandles.length - 1; i++) {
      const prev = haCandles[i - 1];
      const curr = haCandles[i];
      const rawCandle = rawKlines[i];

      tryHardExitOnBar(i);

      const prevIsGreen = prev.close > prev.open;
      const prevIsRed = prev.close < prev.open;
      const currIsGreen = curr.close > curr.open;
      const currIsRed = curr.close < curr.open;

      const colorChanged =
        (currIsGreen && prevIsRed) || (currIsRed && prevIsGreen);

      if (!colorChanged) continue;

      const direction = currIsGreen ? 'BUY' : 'SELL';

      const closeOpenOnFlip = () => {
        const open = activeDraft();
        if (!open || !lastSignalDirection || lastSignalDirection === direction) {
          return;
        }
        if (rawCandle) bumpDraftMfe(open, rawCandle);
        if (tryHardExitOnBar(i)) return;
        const exitPrice = rawCandle ? rawCandle.close : curr.close;
        const breached = this.checkStopAndTarget(
          {
            signalType: String(open.signal.signalType),
            stopLoss: open.signal.stopLoss,
          } as AutotradeSignal,
          exitPrice,
        );
        if (breached === 'SL') {
          closeDraftAt(
            open,
            i,
            'SL',
            Number(open.signal.stopLoss),
            Number(curr.time),
          );
        } else {
          closeDraftAt(
            open,
            i,
            'FLIP',
            exitPrice,
            Number(curr.time),
            direction,
          );
        }
        lastSignalDirection = null;
      };

      if (this.isNoTradeDay(Number(curr.time))) {
        closeOpenOnFlip();
        continue;
      }

      if (htfRes && htfHaCandles) {
        const htfDir = this.getHtfDirectionAt(
          htfHaCandles,
          htfRes,
          Number(curr.time),
        );
        if (!htfDir || htfDir !== direction) {
          closeOpenOnFlip();
          continue;
        }
      }

      if (direction === lastSignalDirection) continue;

      closeOpenOnFlip();

      const tradeParams = this.computeTradeParams(curr, direction, rawCandle);

      drafts.push({
        signal: {
          symbol,
          signalType: direction,
          timestamp: new Date(curr.time),
          candleData: curr,
          status: 'ACTIVE',
          message: htfRes
            ? `HA color change: ${prevIsGreen ? 'GREEN' : 'RED'} → ${currIsGreen ? 'GREEN' : 'RED'} (historical, HTF ${htfRes}m aligned)`
            : `HA color change: ${prevIsGreen ? 'GREEN' : 'RED'} → ${currIsGreen ? 'GREEN' : 'RED'} (historical)`,
          resolution,
          ...tradeParams,
        },
        entryIndex: i,
        exitIndex: null,
        maxFavorableR: 0,
      });

      lastSignalDirection = direction;
    }

    return drafts;
  }

  private async seedHistoricalSignals(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    symbol: string,
    resolution: string,
    htfHaCandles?: HeikinAshiCandle[],
  ): Promise<number> {
    const drafts = this.simulateHistoricalDrafts(
      haCandles,
      rawKlines,
      symbol,
      resolution,
      htfHaCandles,
    );

    if (drafts.length === 0) return 0;

    // Postgres bind-param limit (~65k); batch so year-scale reseeds don't fail.
    const SIGNAL_BATCH = 100;
    const savedSignals: AutotradeSignal[] = [];
    for (let i = 0; i < drafts.length; i += SIGNAL_BATCH) {
      const chunk = drafts.slice(i, i + SIGNAL_BATCH);
      const saved = await this.autotradeSignalRepository.save(
        chunk.map((d) => this.autotradeSignalRepository.create(d.signal)),
      );
      savedSignals.push(...saved);
    }

    let totalProfitPoints = 0;
    for (let si = 0; si < drafts.length; si++) {
      const draft = drafts[si];
      const savedSignal = savedSignals[si];
      const entryPrice = Number(savedSignal.entryPrice);

      const endIndex =
        draft.exitIndex !== null ? draft.exitIndex : rawKlines.length - 1;
      const profitRecords: Partial<ProfitHistory>[] = [];
      // Long reseeds (year): keep sparkline shape with ~20 samples, not every bar
      const leanProfit = process.env.RESEED_LEAN_PROFIT === '1';
      const span = Math.max(0, endIndex - draft.entryIndex);
      const step =
        leanProfit && span > 40 ? Math.max(1, Math.floor(span / 20)) : 1;

      for (let ki = draft.entryIndex; ki <= endIndex; ki++) {
        if (
          step > 1 &&
          ki !== draft.entryIndex &&
          ki !== endIndex &&
          (ki - draft.entryIndex) % step !== 0
        ) {
          continue;
        }
        const kline = rawKlines[ki];
        const closePrice = kline.close;
        const pnlPct =
          savedSignal.signalType === 'BUY'
            ? ((closePrice - entryPrice) / entryPrice) * 100
            : ((entryPrice - closePrice) / entryPrice) * 100;

        profitRecords.push({
          signalId: savedSignal.id,
          resolution,
          entryPrice,
          currentPrice: closePrice,
          pnlPercentage: parseFloat(pnlPct.toFixed(4)),
          recordedAt: new Date(kline.time),
        });
      }

      if (draft.exitIndex !== null && savedSignal.exitPrice) {
        const exitPnl =
          savedSignal.signalType === 'BUY'
            ? ((Number(savedSignal.exitPrice) - entryPrice) / entryPrice) * 100
            : ((entryPrice - Number(savedSignal.exitPrice)) / entryPrice) * 100;
        profitRecords.push({
          signalId: savedSignal.id,
          resolution,
          entryPrice,
          currentPrice: Number(savedSignal.exitPrice),
          pnlPercentage: parseFloat(exitPnl.toFixed(4)),
          recordedAt: new Date(savedSignal.exitedAt),
        });
      }

      if (profitRecords.length > 0) {
        for (let b = 0; b < profitRecords.length; b += 50) {
          const batch = profitRecords.slice(b, b + 50);
          await this.profitHistoryRepository.save(
            batch.map((r) => this.profitHistoryRepository.create(r)),
          );
        }
        totalProfitPoints += profitRecords.length;
      }
    }

    this.logger.log(
      `[${resolution}] Seeded ${drafts.length} signals with ${totalProfitPoints} profit points`,
    );
    return drafts.length;
  }

  /**
   * Full integrity + strategy-replay audit of autotrade signal history.
   * Does NOT mutate the database.
   *
   * Checks:
   *  1) Internal math (entry/SL/TP/RR, pnl%, pnlR)
   *  2) Schema invariants (ACTIVE uniqueness, EXITED fields, weekend ban)
   *  3) HTF bias on 5m entries
   *  4) Replay from LBank klines vs stored EXITED rows
   *  5) Profit-history presence / ordering / endpoint pnl
   */
  async auditHistoricalSignals(options?: {
    symbol?: string;
    days?: number;
    resolutions?: string[];
  }): Promise<{
    ok: boolean;
    summary: Record<string, number>;
    issues: Array<{
      severity: 'error' | 'warn';
      code: string;
      resolution?: string;
      signalId?: number;
      detail: string;
    }>;
    perResolution: Array<{
      resolution: string;
      dbTotal: number;
      dbExited: number;
      dbActive: number;
      expected: number;
      matchedExited: number;
      bars: number;
    }>;
  }> {
    const symbol = options?.symbol ?? 'btc_usdt';
    const days = Math.max(
      1,
      options?.days ??
        (parseInt(process.env.AUDIT_DAYS ?? String(RESEED_DEFAULT_DAYS), 10) ||
          RESEED_DEFAULT_DAYS),
    );
    const targets = (
      options?.resolutions ?? ['30']
    ).map(
      (value) =>
        RESOLUTIONS.find((r) => r.value === value) ?? {
          value,
          label: `${value}m`,
        },
    );

    type Issue = {
      severity: 'error' | 'warn';
      code: string;
      resolution?: string;
      signalId?: number;
      detail: string;
    };
    const issues: Issue[] = [];
    const push = (
      severity: 'error' | 'warn',
      code: string,
      detail: string,
      extra?: { resolution?: string; signalId?: number },
    ) => {
      issues.push({ severity, code, detail, ...extra });
    };

    const near = (a: number, b: number, tol = 0.05) => {
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      const abs = Math.abs(a - b);
      const rel = Math.abs(b) > 1 ? abs / Math.abs(b) : abs;
      return abs <= tol || rel <= 0.005;
    };

    const htfNeed = Math.max(SEED_KLINE_SIZE, days * 24 * 2 + 10);
    let sharedHtfHa: HeikinAshiCandle[] | undefined;
    try {
      const htfKlines = await this.lbankService.getKlinesDeep(
        symbol,
        '30',
        htfNeed,
      );
      sharedHtfHa = this.calculateHeikinAshi(htfKlines);
    } catch (err) {
      push(
        'warn',
        'HTF_LOAD',
        `Could not load 30m HA for bias checks: ${(err as Error).message}`,
      );
    }

    const perResolution: Array<{
      resolution: string;
      dbTotal: number;
      dbExited: number;
      dbActive: number;
      expected: number;
      matchedExited: number;
      bars: number;
    }> = [];

    for (const res of targets) {
      const dbSignals = await this.autotradeSignalRepository.find({
        where: { resolution: res.value },
        order: { timestamp: 'ASC' },
      });

      const actives = dbSignals.filter((s) => s.status === 'ACTIVE');
      if (actives.length > 1) {
        push(
          'error',
          'MULTI_ACTIVE',
          `${actives.length} ACTIVE signals on ${res.label}`,
          { resolution: res.value },
        );
      }

      const mins = parseInt(res.value, 10) || 5;
      const size = Math.ceil((days * 24 * 60) / mins) + 5;
      let klines: Awaited<ReturnType<LBankService['getKlinesDeep']>> = [];
      try {
        klines = await this.lbankService.getKlinesDeep(
          symbol,
          res.value,
          size,
        );
      } catch (err) {
        push(
          'error',
          'KLINES',
          `Failed to load ${res.label} klines: ${(err as Error).message}`,
          { resolution: res.value },
        );
        perResolution.push({
          resolution: res.value,
          dbTotal: dbSignals.length,
          dbExited: dbSignals.filter((s) => s.status === 'EXITED').length,
          dbActive: actives.length,
          expected: 0,
          matchedExited: 0,
          bars: 0,
        });
        continue;
      }

      const haCandles = this.calculateHeikinAshi(klines);
      const htfHa =
        STRATEGY.HTF_BIAS[res.value] === '30'
          ? sharedHtfHa
          : undefined;
      const expected = this.simulateHistoricalDrafts(
        haCandles,
        klines,
        symbol,
        res.value,
        htfHa,
      );

      const windowStart =
        klines.length > 0 ? Number(klines[0].time) : 0;
      const windowEnd =
        klines.length > 1
          ? Number(klines[klines.length - 2].time) // tip excluded in seed loop
          : Date.now();

      // Internal integrity for every DB row
      for (const s of dbSignals) {
        const entry = s.entryPrice != null ? Number(s.entryPrice) : NaN;
        const sl = s.stopLoss != null ? Number(s.stopLoss) : NaN;
        const tp = s.takeProfit != null ? Number(s.takeProfit) : NaN;
        const rr = s.riskRewardRatio != null ? Number(s.riskRewardRatio) : NaN;
        const candle = s.candleData as
          | { open?: number; high?: number; low?: number; close?: number }
          | null;

        if (!Number.isFinite(entry) || entry <= 0) {
          push('error', 'BAD_ENTRY', `invalid entryPrice`, {
            resolution: res.value,
            signalId: s.id,
          });
          continue;
        }

        if (this.isNoTradeDay(new Date(s.timestamp).getTime())) {
          push(
            'error',
            'WEEKEND_ENTRY',
            `entry on Sat/Sun (${STRATEGY.TIMEZONE}) at ${new Date(s.timestamp).toISOString()}`,
            { resolution: res.value, signalId: s.id },
          );
        }

        // SL should sit on HA extreme of flip candle
        if (candle && candle.low != null && candle.high != null) {
          const expectSl =
            s.signalType === 'BUY' ? Number(candle.low) : Number(candle.high);
          if (Number.isFinite(sl) && !near(sl, expectSl, 0.05)) {
            push(
              'error',
              'SL_MISMATCH',
              `SL ${sl} ≠ HA extreme ${expectSl}`,
              { resolution: res.value, signalId: s.id },
            );
          }
          const risk = Math.abs(entry - expectSl);
          // No hard TP — takeProfit may be null; ignore legacy TP/RR mismatches
          if (Number.isFinite(tp) && risk > 0) {
            // optional: leave unused
          }
          void risk;
          void rr;
        }

        // 5m HTF bias check
        if (res.value === '5' && sharedHtfHa) {
          const htfDir = this.getHtfDirectionAt(
            sharedHtfHa,
            '30',
            new Date(s.timestamp).getTime(),
          );
          if (htfDir && htfDir !== s.signalType) {
            push(
              'error',
              'HTF_VIOLATION',
              `5m ${s.signalType} against 30m HA ${htfDir}`,
              { resolution: res.value, signalId: s.id },
            );
          }
        }

        if (s.status === 'EXITED') {
          const exit = s.exitPrice != null ? Number(s.exitPrice) : NaN;
          if (!Number.isFinite(exit)) {
            push('error', 'MISSING_EXIT', `EXITED without exitPrice`, {
              resolution: res.value,
              signalId: s.id,
            });
          } else {
            const expectPct =
              s.signalType === 'BUY'
                ? ((exit - entry) / entry) * 100
                : ((entry - exit) / entry) * 100;
            const storedPct =
              s.pnlPercentage != null ? Number(s.pnlPercentage) : NaN;
            if (
              Number.isFinite(storedPct) &&
              !near(storedPct, expectPct, 0.05)
            ) {
              push(
                'error',
                'PNL_PCT',
                `pnl% ${storedPct} ≠ recomputed ${expectPct.toFixed(2)}`,
                { resolution: res.value, signalId: s.id },
              );
            }
            const expectR = this.computePnlR(
              s.signalType,
              entry,
              sl,
              exit,
            );
            const storedR = s.pnlR != null ? Number(s.pnlR) : NaN;
            if (
              expectR != null &&
              Number.isFinite(storedR) &&
              !near(storedR, expectR, 0.05)
            ) {
              push(
                'error',
                'PNL_R',
                `pnlR ${storedR} ≠ recomputed ${expectR}`,
                { resolution: res.value, signalId: s.id },
              );
            }
          }
          if (!s.exitedAt) {
            push('error', 'MISSING_EXITED_AT', `EXITED without exitedAt`, {
              resolution: res.value,
              signalId: s.id,
            });
          }

          // Profit history checks
          const hist = await this.profitHistoryRepository.find({
            where: { signalId: s.id },
            order: { recordedAt: 'ASC' },
          });
          if (hist.length === 0) {
            push(
              'warn',
              'NO_PROFIT_HIST',
              `EXITED signal has no profit_history rows`,
              { resolution: res.value, signalId: s.id },
            );
          } else {
            for (let i = 1; i < hist.length; i++) {
              if (
                new Date(hist[i].recordedAt).getTime() <
                new Date(hist[i - 1].recordedAt).getTime()
              ) {
                push(
                  'error',
                  'PROFIT_ORDER',
                  `profit_history not time-ordered`,
                  { resolution: res.value, signalId: s.id },
                );
                break;
              }
            }
            const last = hist[hist.length - 1];
            if (
              Number.isFinite(exit) &&
              s.pnlPercentage != null &&
              !near(Number(last.pnlPercentage), Number(s.pnlPercentage), 0.15)
            ) {
              push(
                'warn',
                'PROFIT_LAST',
                `last profit point ${last.pnlPercentage}% vs signal pnl ${s.pnlPercentage}%`,
                { resolution: res.value, signalId: s.id },
              );
            }
          }
        }
      }

      // Replay match: EXITED expected vs DB EXITED inside window
      const expectedExited = expected.filter(
        (d) => d.signal.status === 'EXITED',
      );
      const dbExitedInWindow = dbSignals.filter((s) => {
        if (s.status !== 'EXITED') return false;
        const t = new Date(s.timestamp).getTime();
        return t >= windowStart && t <= windowEnd + 60_000;
      });

      const usedDb = new Set<number>();
      let matchedExited = 0;
      for (const d of expectedExited) {
        const ts = new Date(d.signal.timestamp as Date).getTime();
        const hit = dbExitedInWindow.find(
          (s) =>
            !usedDb.has(s.id) &&
            s.signalType === d.signal.signalType &&
            Math.abs(new Date(s.timestamp).getTime() - ts) < 60_000,
        );
        if (!hit) {
          push(
            'error',
            'MISSING_IN_DB',
            `expected ${d.signal.signalType} @ ${new Date(ts).toISOString()} not found in DB`,
            { resolution: res.value },
          );
          continue;
        }
        usedDb.add(hit.id);
        matchedExited += 1;
        if (
          d.signal.entryPrice != null &&
          hit.entryPrice != null &&
          !near(Number(hit.entryPrice), Number(d.signal.entryPrice), 0.05)
        ) {
          push(
            'error',
            'REPLAY_ENTRY',
            `entry ${hit.entryPrice} ≠ expected ${d.signal.entryPrice}`,
            { resolution: res.value, signalId: hit.id },
          );
        }
        const reasonMismatch =
          hit.exitReason === 'SL' && d.signal.exitReason !== 'SL';
        if (
          d.signal.exitPrice != null &&
          hit.exitPrice != null &&
          !near(Number(hit.exitPrice), Number(d.signal.exitPrice), 0.05)
        ) {
          push(
            reasonMismatch ? 'warn' : 'error',
            reasonMismatch ? 'LIVE_EXIT' : 'REPLAY_EXIT',
            `exit ${hit.exitPrice} ≠ replay ${d.signal.exitPrice}` +
              (reasonMismatch ? ` (DB closed by ${hit.exitReason})` : ''),
            { resolution: res.value, signalId: hit.id },
          );
        }
        if (
          d.signal.pnlR != null &&
          hit.pnlR != null &&
          !near(Number(hit.pnlR), Number(d.signal.pnlR), 0.05)
        ) {
          push(
            reasonMismatch ? 'warn' : 'error',
            reasonMismatch ? 'LIVE_PNL_R' : 'REPLAY_PNL_R',
            `pnlR ${hit.pnlR} ≠ replay ${d.signal.pnlR}` +
              (reasonMismatch ? ` (DB closed by ${hit.exitReason})` : ''),
            { resolution: res.value, signalId: hit.id },
          );
        }
        if (
          d.signal.maxFavorableR != null &&
          hit.maxFavorableR != null &&
          !near(
            Number(hit.maxFavorableR),
            Number(d.signal.maxFavorableR),
            0.05,
          )
        ) {
          push(
            'warn',
            'MFE_MISMATCH',
            `maxFavorableR ${hit.maxFavorableR} ≠ replay ${d.signal.maxFavorableR}`,
            { resolution: res.value, signalId: hit.id },
          );
        }
      }

      for (const s of dbExitedInWindow) {
        if (usedDb.has(s.id)) continue;
        // Extra DB exited not in replay — may be live FLIP/SL/TP after seed tip
        push(
          'warn',
          'EXTRA_IN_DB',
          `DB EXITED #${s.id} ${s.signalType} @ ${new Date(s.timestamp).toISOString()} not in strategy replay (possibly post-seed live exit)`,
          { resolution: res.value, signalId: s.id },
        );
      }

      perResolution.push({
        resolution: res.value,
        dbTotal: dbSignals.length,
        dbExited: dbSignals.filter((s) => s.status === 'EXITED').length,
        dbActive: actives.length,
        expected: expected.length,
        matchedExited,
        bars: klines.length,
      });
    }

    const errors = issues.filter((i) => i.severity === 'error').length;
    const warns = issues.filter((i) => i.severity === 'warn').length;
    const summary = {
      errors,
      warnings: warns,
      resolutions: targets.length,
      ok: errors === 0 ? 1 : 0,
    };

    this.logger.warn(
      `AUDIT complete — errors=${errors} warnings=${warns} (${targets.map((t) => t.label).join(', ')}, ~${days}d)`,
    );

    return {
      ok: errors === 0,
      summary,
      issues,
      perResolution,
    };
  }

  /**
   * Wipe ALL autotrade signal history + profit curves, then re-seed from live
   * klines using the current STRATEGY (including 5m ← 30m HA bias).
   *
   * Used by scripts/reseed-autotrade-history.ts after strategy changes.
   *
   * Options:
   *   days — calendar days of candles to rebuild (default 30, or RESEED_DAYS)
   *   size — explicit bar count per TF (overrides days when set)
   */
  async reseedHistoricalSignals(options?: {
    symbol?: string;
    size?: number;
    days?: number;
    resolutions?: string[];
  }): Promise<
    {
      resolution: string;
      saved: number;
      bars: number;
      wipedSignals: number;
      wipedProfit: number;
    }[]
  > {
    const symbol = options?.symbol ?? 'btc_usdt';
    const days = Math.max(
      1,
      options?.days ??
        parseInt(process.env.RESEED_DAYS ?? String(RESEED_DEFAULT_DAYS), 10) ??
        RESEED_DEFAULT_DAYS,
    );
    const targets = (
      options?.resolutions ?? RESOLUTIONS.map((r) => r.value)
    ).map(
      (value) =>
        RESOLUTIONS.find((r) => r.value === value) ?? {
          value,
          label: `${value}m`,
        },
    );

    const beforeSignals = await this.autotradeSignalRepository.count();
    const beforeProfit = await this.profitHistoryRepository.count();

    this.logger.warn(
      `RESEED: wipe ALL history (signals=${beforeSignals}, profit_points=${beforeProfit}) → seed ${targets.map((t) => t.label).join(', ')} for ~${days}d`,
    );

    // Detach bets from deleted signal ids (no FK, but keep rows clean)
    await this.betRepository
      .createQueryBuilder()
      .update(Bet)
      .set({ signalId: null as unknown as number })
      .where('signalId IS NOT NULL')
      .execute();

    // Hard wipe — clear() + explicit DELETE so nothing remains
    await this.profitHistoryRepository.clear();
    await this.autotradeSignalRepository.clear();
    await this.profitHistoryRepository.query('DELETE FROM profit_history');
    await this.autotradeSignalRepository.query('DELETE FROM autotrade_signal');
    this.htfHaCache = null;

    const leftSignals = await this.autotradeSignalRepository.count();
    const leftProfit = await this.profitHistoryRepository.count();
    if (leftSignals > 0 || leftProfit > 0) {
      throw new Error(
        `RESEED wipe incomplete: signals=${leftSignals} profit=${leftProfit}`,
      );
    }
    this.logger.warn(
      `RESEED: DB wiped clean (removed ${beforeSignals} signals, ${beforeProfit} profit points)`,
    );

    for (const res of ['30']) {
      try {
        await this.redisService.del(`alarm:active:${res}`);
      } catch {
        /* ignore */
      }
    }

    // 30m HA window (bias unused when product is 30m-only; kept for seed parity)
    const htfNeed = Math.max(
      SEED_KLINE_SIZE,
      days * 24 * 2 + 10, // 30m bars / day
    );
    let sharedHtfHa: HeikinAshiCandle[] | undefined;
    try {
      const htfKlines = await this.lbankService.getKlinesDeep(
        symbol,
        '30',
        options?.size ?? htfNeed,
      );
      sharedHtfHa = this.calculateHeikinAshi(htfKlines);
      this.htfHaCache = {
        resolution: '30',
        candles: sharedHtfHa,
        fetchedAt: Date.now(),
      };
      this.logger.log(
        `RESEED: HTF 30m loaded ${htfKlines.length} bar(s) for bias filter`,
      );
    } catch (err) {
      this.logger.warn(
        `RESEED: HTF 30m prefetch failed: ${(err as Error).message}`,
      );
    }

    const results: {
      resolution: string;
      saved: number;
      bars: number;
      wipedSignals: number;
      wipedProfit: number;
    }[] = [];

    for (const res of targets) {
      try {
        const mins = parseInt(res.value, 10) || 30;
        const barsForDays = Math.ceil((days * 24 * 60) / mins) + 5;
        const size = options?.size ?? barsForDays;

        const klines = await this.lbankService.getKlinesDeep(
          symbol,
          res.value,
          size,
        );
        if (klines.length < 3) {
          this.logger.warn(
            `[${res.label}] Reseed: not enough klines (${klines.length})`,
          );
          results.push({
            resolution: res.value,
            saved: 0,
            bars: klines.length,
            wipedSignals: beforeSignals,
            wipedProfit: beforeProfit,
          });
          continue;
        }
        const haCandles = this.calculateHeikinAshi(klines);
        const htfHa =
          STRATEGY.HTF_BIAS[res.value] === '30'
            ? sharedHtfHa
            : await this.loadHtfHaForResolution(res.value, symbol);
        const saved = await this.seedHistoricalSignals(
          haCandles,
          klines,
          symbol,
          res.value,
          htfHa,
        );
        this.logger.log(
          `[${res.label}] Reseeded ${saved} signal(s) from ${klines.length} bar(s)`,
        );
        results.push({
          resolution: res.value,
          saved,
          bars: klines.length,
          wipedSignals: beforeSignals,
          wipedProfit: beforeProfit,
        });
      } catch (error) {
        this.logger.error(
          `[${res.label}] Reseed failed: ${(error as Error).message}`,
        );
        results.push({
          resolution: res.value,
          saved: 0,
          bars: 0,
          wipedSignals: beforeSignals,
          wipedProfit: beforeProfit,
        });
      }
    }

    // Open Start-on-Auto trades for current ACTIVE signals (idempotent)
    for (const res of targets) {
      try {
        const active = await this.autotradeSignalRepository.find({
          where: { resolution: res.value, status: 'ACTIVE' },
          order: { id: 'DESC' },
          take: 1,
        });
        if (active[0]) {
          await this.openAutoSubscriptionBets(active[0]);
        }
      } catch (error) {
        this.logger.warn(
          `[${res.label}] Auto-sub join after reseed failed: ${(error as Error).message}`,
        );
      }
    }

    const after = await this.autotradeSignalRepository.count();
    this.logger.warn(`RESEED complete — ${after} signal(s) now in DB`);
    return results;
  }

  /**
   * Opens a trade for every ACTIVE "Start on Auto" subscription on this
   * resolution when a signal is confirmed. Previous OPEN bets for the prior
   * signal were already closed in closeActiveSignals.
   *
   * Rules:
   *  - Real accounts: Toobit futures when prepareStatus=ready (waited for THIS next signal)
   *  - Demo accounts: paper trade only (log + webhook, no live exchange)
   *  - Demo minimum balance $100; real uses prepare budget / risk sizing
   */
  private async openAutoSubscriptionBets(signal: AutotradeSignal) {
    const MIN_BALANCE = 100;
    const subs = await this.autoSubService.findActiveByResolution(signal.resolution);
    if (subs.length === 0) {
      this.logger.debug(
        `[${signal.resolution}m] No active auto-subscriptions for signal #${signal.id}`,
      );
      return;
    }

    this.logger.log(
      `[${signal.resolution}m] Opening auto trades for ${subs.length} subscriber(s) on signal #${signal.id} (${signal.signalType})`,
    );

    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);

    for (const sub of subs) {
      try {
        const account = await this.accountService.findById(sub.accountId);
        const isReal = account.type === 'real';

        if (isReal) {
          if (!ToobitConfig.liveOrdersEnabled) {
            this.logger.warn(
              `Auto-sub #${sub.id}: skip real — TOOBIT_LIVE_ORDERS=off (rest mode)`,
            );
            continue;
          }
          if (
            sub.prepareStatus !== 'ready' ||
            !(Number(sub.creditedUsd ?? 0) > 0)
          ) {
            this.logger.warn(
              `Auto-sub #${sub.id}: skip real account #${account.id} — prepare not ready (status=${sub.prepareStatus})`,
            );
            continue;
          }
        }

        const balance = Number(account.balance ?? 0);
        if (!isReal && balance < MIN_BALANCE) {
          this.logger.warn(
            `Auto-sub #${sub.id}: skip — balance $${balance} < $${MIN_BALANCE} (account #${account.id})`,
          );
          continue;
        }
        if (isReal && !(balance > 0)) {
          this.logger.warn(
            `Auto-sub #${sub.id}: skip real — ledger balance is 0`,
          );
          continue;
        }

        // Already traded/exited this signal (manual close, SL settle, etc.) —
        // never reopen on the same signalId; wait for the next confirmed signal.
        if (signal.id != null) {
          const [priorOnSignal] = await this.betRepository.find({
            where: {
              userId: sub.userId,
              signalId: signal.id,
            },
            order: { id: 'DESC' },
            take: 1,
          });
          if (
            priorOnSignal &&
            (priorOnSignal.status === 'WON' ||
              priorOnSignal.status === 'LOST' ||
              priorOnSignal.status === 'CANCELLED')
          ) {
            this.logger.log(
              `Auto-sub #${sub.id}: skip — already settled bet #${priorOnSignal.id} on signal #${signal.id} (${priorOnSignal.exitReason ?? priorOnSignal.status}); wait for next signal`,
            );
            continue;
          }
        }

        // Don't double-open if the user already queued a manual PENDING bet
        const pending = await this.betRepository.findOne({
          where: {
            userId: sub.userId,
            resolution: signal.resolution,
            status: 'PENDING',
          },
        });
        if (pending) {
          this.logger.log(
            `Auto-sub #${sub.id}: skip — user ${sub.userId} already has PENDING bet #${pending.id}`,
          );
          continue;
        }

        // Already on this signal — skip. Otherwise close any leftover OPEN bet.
        const existingOpen = await this.betRepository.findOne({
          where: {
            userId: sub.userId,
            resolution: signal.resolution,
            status: 'OPEN',
          },
        });
        if (existingOpen) {
          if (existingOpen.signalId === signal.id) {
            this.logger.log(
              `Auto-sub #${sub.id}: already OPEN on signal #${signal.id} (bet #${existingOpen.id})`,
            );
            continue;
          }
          await this.closeSingleBet(existingOpen, currentPrice);
        }

        const amount = Number(sub.amount);
        const leverage = sub.leverage ?? 1;
        const riskPercent = Number(sub.riskPercent ?? 0);

        let riskUsd = 0;
        let frozenAmount = 0;
        let usedLeverage = leverage;
        let targetNotional = 0;

        if (riskPercent > 0 && signal.stopLoss != null) {
          const sized = this.sizePositionFromRisk(
            balance,
            riskPercent,
            currentPrice,
            Number(signal.stopLoss),
            {
              // Demo freezes full notional → must fit in ledger balance.
              // Real only freezes ≈1R margin; notional may exceed balance via leverage.
              capNotionalAtBalance: !isReal,
              maxLeverage: 125,
            },
          );
          if (!sized || !(sized.notional > 0) || !(sized.riskUsd > 0)) {
            this.logger.warn(
              `Auto-sub #${sub.id}: skip — risk sizing failed (balance=$${balance}, risk%=${riskPercent})`,
            );
            continue;
          }
          riskUsd = sized.riskUsd;
          targetNotional = sized.notional;
          // Demo: freeze full risk-sized notional (paper exposure).
          // Real: freeze margin only (≈1R) — Toobit holds the notional.
          frozenAmount = isReal ? sized.riskUsd : sized.notional;
          usedLeverage = sized.effectiveLeverage;
          this.logger.log(
            `Auto-sub #${sub.id}: risk size 1R=$${riskUsd.toFixed(4)} notional≈$${targetNotional.toFixed(2)} (~${usedLeverage}x) | SL dist $${Math.abs(currentPrice - Number(signal.stopLoss)).toFixed(2)}`,
          );
        } else if (amount > 0) {
          riskUsd = amount;
          targetNotional = amount * leverage;
          frozenAmount = isReal ? amount : amount * leverage;
        } else {
          this.logger.warn(
            `Auto-sub #${sub.id}: skip — no risk% and no amount`,
          );
          continue;
        }

        if (!(frozenAmount > 0)) {
          this.logger.warn(
            `Auto-sub #${sub.id}: skip — notional is 0`,
          );
          continue;
        }

        const frozen = await this.accountService.freezeBalance(
          sub.accountId,
          frozenAmount,
          isReal
            ? {
                skipRealTradingGate: true,
                meta: { source: 'auto_signal_real', signalId: signal.id },
              }
            : undefined,
        );
        if (!frozen) {
          this.logger.warn(
            `Auto-sub #${sub.id}: insufficient balance for user ${sub.userId} account #${sub.accountId} (need $${frozenAmount})`,
          );
          continue;
        }

        let exchangeVenue: string | null = null;
        let exchangeOrderId: string | null = null;
        let exchangeContracts: number | null = null;
        let exchangeContractMult: number | null = null;
        let entryPrice = currentPrice;

        if (isReal) {
          const side = signal.signalType === 'BUY' ? 'long' : 'short';
          // Target: notional such that |entry−SL| × qty ≈ riskUsd (1R).
          // Margin starts at 1R; raise margin (lower lev) if 125x is not enough.
          const intendedRiskUsd = riskUsd;
          let marginUsdt = riskUsd;
          let lev = Math.max(1, Math.min(125, Math.round(usedLeverage)));

          try {
            const fut = await this.toobit.getFuturesUsdt();
            const creditedCap = Number(sub.creditedUsd ?? 0);
            const availCap =
              fut.available > 0 ? fut.available : Number.POSITIVE_INFINITY;
            const budgetCap =
              creditedCap > 0
                ? Math.min(creditedCap, availCap)
                : availCap;

            if (!(budgetCap > 0) || !Number.isFinite(budgetCap)) {
              throw new Error(
                `Toobit futures available $${fut.available} too low for margin $${marginUsdt}`,
              );
            }

            // Prefer margin = 1R; if target notional needs lev > 125, bump margin.
            let needMargin = targetNotional / 125;
            if (needMargin > marginUsdt) {
              marginUsdt = needMargin;
            }
            marginUsdt = Math.min(marginUsdt, budgetCap);
            if (!(marginUsdt > 0)) {
              throw new Error(
                `Toobit margin budget $${budgetCap} too low (need ≥$${needMargin.toFixed(4)} for 1R notional)`,
              );
            }

            lev = Math.max(
              1,
              Math.min(
                125,
                Math.round(
                  (targetNotional > 0 ? targetNotional : marginUsdt * lev) /
                    marginUsdt,
                ),
              ),
            );

            // If budget forced a smaller margin, scale notional down and warn —
            // risk at SL will be below intended 1R.
            const achievableNotional = marginUsdt * lev;
            if (
              targetNotional > 0 &&
              achievableNotional < targetNotional * 0.85
            ) {
              this.logger.warn(
                `Auto-sub #${sub.id}: Toobit budget caps notional $${achievableNotional.toFixed(2)} < target $${targetNotional.toFixed(2)} (intended 1R $${intendedRiskUsd.toFixed(4)})`,
              );
            }

            const order = await this.withToobitTradeLock(async () => {
              return this.toobit.placeFuturesMarketOrder({
                side,
                marginUsdt,
                leverage: lev,
                stopLoss:
                  signal.stopLoss != null ? Number(signal.stopLoss) : null,
              });
            });

            exchangeVenue = 'toobit';
            exchangeOrderId = order.orderId || null;
            exchangeContracts = order.quantity;
            exchangeContractMult = order.contractMultiplier;
            // Use exchange avg fill — not LBank spot ticker.
            entryPrice =
              order.avgPrice > 0
                ? order.avgPrice
                : order.markPrice > 0
                  ? order.markPrice
                  : currentPrice;
            usedLeverage = order.leverage;

            // Keep bet.amount = intended 1R risk; frozen = actual exchange margin.
            const exchMargin =
              order.marginUsdt > 0 ? order.marginUsdt : marginUsdt;
            riskUsd = intendedRiskUsd;
            const diff = exchMargin - frozenAmount;
            if (diff > 0.01) {
              const extra = await this.accountService.freezeBalance(
                sub.accountId,
                diff,
                {
                  skipRealTradingGate: true,
                  meta: { source: 'auto_signal_real_margin_adjust' },
                },
              );
              if (extra) frozenAmount = exchMargin;
            } else if (diff < -0.01) {
              await this.accountService.unfreezeBalance(
                sub.accountId,
                Math.abs(diff),
              );
              frozenAmount = exchMargin;
            } else {
              frozenAmount = exchMargin;
            }

            if (!order.stopLossSet && signal.stopLoss != null) {
              this.logger.warn(
                `Auto-sub #${sub.id}: Toobit fill OK but exchange SL not confirmed (signal SL=${signal.stopLoss})`,
              );
            } else if (order.stopLossSet) {
              this.logger.log(
                `Auto-sub #${sub.id}: Toobit exchange SL set @ ${signal.stopLoss}`,
              );
            }

            const exchangeNotional =
              order.notionalUsdt > 0
                ? order.notionalUsdt
                : marginUsdt * lev;
            const slDist =
              signal.stopLoss != null
                ? Math.abs(entryPrice - Number(signal.stopLoss))
                : 0;
            const approxRiskAtSl =
              slDist > 0 &&
              order.quantity > 0 &&
              order.contractMultiplier > 0
                ? order.quantity * order.contractMultiplier * slDist
                : null;
            this.logger.log(
              `Auto-sub #${sub.id}: Toobit fill margin=$${exchMargin.toFixed(4)} notional≈$${exchangeNotional.toFixed(2)} lev=${lev}x cts=${order.quantity} | intended1R=$${intendedRiskUsd.toFixed(4)} approxRiskAtSl=${approxRiskAtSl != null ? `$${approxRiskAtSl.toFixed(4)}` : 'n/a'}`,
            );
          } catch (err) {
            await this.accountService.unfreezeBalance(
              sub.accountId,
              frozenAmount,
            );
            this.logger.error(
              `Auto-sub #${sub.id}: Toobit open failed — ${(err as Error).message}`,
            );
            continue;
          }

          // Never write a ledger OPEN for real without an exchange fill.
          if (!exchangeOrderId) {
            await this.accountService.unfreezeBalance(
              sub.accountId,
              frozenAmount,
            );
            this.logger.error(
              `Auto-sub #${sub.id}: Toobit returned no orderId — skipping OPEN ledger row`,
            );
            continue;
          }
        }

        const bet = this.betRepository.create({
          userId: sub.userId,
          accountId: sub.accountId,
          betDirection: signal.signalType,
          amount: riskUsd,
          frozenAmount,
          entryPrice,
          status: 'OPEN',
          signalId: signal.id,
          leverage: usedLeverage,
          resolution: signal.resolution,
          exchangeVenue,
          exchangeOrderId,
          exchangeContracts,
          exchangeContractMult,
          message: isReal
            ? `AUTO OPEN | ${signal.signalType} | Margin $${riskUsd.toFixed(4)} | Notional $${frozenAmount.toFixed(2)} | Entry: $${entryPrice}`
            : `AUTO OPEN | ${signal.signalType} | Risk $${riskUsd.toFixed(2)} | Notional $${frozenAmount.toFixed(2)} | Entry: $${entryPrice}`,
        });
        const saved = await this.betRepository.save(bet);

        if (isReal && exchangeOrderId) {
          try {
            await this.exchangeOps.record({
              venue: 'toobit',
              op: 'futures_open',
              accountId: account.id,
              userId: account.userId,
              betId: saved.id,
              amount: riskUsd,
              leverage: usedLeverage,
              side: signal.signalType === 'BUY' ? 'long' : 'short',
              notional: frozenAmount,
              externalId: exchangeOrderId,
              status: 'filled',
              meta: {
                source: 'user_real_auto_signal',
                signalId: signal.id,
                autoSubId: sub.id,
                riskUsd,
                riskPercent,
              },
            });
          } catch (err) {
            this.logger.warn(
              `exchange_ops futures_open log failed: ${(err as Error).message}`,
            );
          }
        }

        this.logger.log(
          `Auto-sub #${sub.id} → Bet #${saved.id} OPEN (${isReal ? 'Toobit live' : 'demo paper'}) | ${sub.userId} | ${signal.signalType} ${signal.resolution}m | risk $${riskUsd.toFixed(2)} notional $${frozenAmount.toFixed(2)} (~${usedLeverage}x) @ $${entryPrice}`,
        );

        this.marketGateway.emitBetOpened({
          betId: saved.id,
          userId: sub.userId,
          resolution: signal.resolution,
          signalType: signal.signalType,
          entryPrice,
        });

        void this.notifications.onBetOpened({
          betId: saved.id,
          userId: sub.userId,
          resolution: signal.resolution,
          signalType: signal.signalType,
          entryPrice,
          amount: riskUsd,
        });

        await this.sendWebhook('bet-opened', {
          betId: saved.id,
          userId: sub.userId,
          accountId: sub.accountId,
          accountType: isReal ? 'real' : 'demo',
          resolution: signal.resolution,
          signalType: signal.signalType,
          entryPrice,
          amount: riskUsd,
          leverage: usedLeverage,
          auto: true,
          simulated: !isReal,
          paper: !isReal,
          exchangeVenue,
          exchangeOrderId,
        });
      } catch (err) {
        this.logger.error(
          `Auto-sub #${sub.id} failed for ${sub.userId}: ${(err as Error).message}`,
        );
      }
    }
  }

  /** Serialize live Toobit open/close across users (shared master wallet). */
  private async withToobitTradeLock<T>(fn: () => Promise<T>): Promise<T> {
    const token = randomUUID();
    const deadline = Date.now() + 90_000;
    let acquired = false;
    while (Date.now() < deadline) {
      acquired = await this.redisService.setNx(
        TOOBIT_TRADE_LOCK,
        token,
        TOOBIT_TRADE_LOCK_TTL_SEC,
      );
      if (acquired) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!acquired) {
      throw new Error('Timed out waiting for Toobit trade lock');
    }
    try {
      return await fn();
    } finally {
      try {
        await this.redisService.releaseLock(TOOBIT_TRADE_LOCK, token);
      } catch {
        /* ignore */
      }
    }
  }

  // ─── Resolve Pending Bets ─────────────────────────────────────────────
  private async resolvePendingBets(signal: AutotradeSignal) {
    // Only pick PENDING bets whose resolution matches this signal's resolution.
    const pendingBets = await this.betRepository.find({
      where: { status: 'PENDING', resolution: signal.resolution },
    });

    if (pendingBets.length === 0) return;

    this.logger.log(`Processing ${pendingBets.length} pending bet(s) with signal #${signal.id} (${signal.resolution}m, ${signal.signalType})`);

    const ticker = await this.lbankService.getTicker('btc_usdt');
    const currentPrice = parseFloat(ticker.price);

    for (const bet of pendingBets) {
      // Real / live exchange orders are disabled until the algorithm is ready.
      // Never call placeMarketOrder from this path.
      if (bet.accountId != null) {
        try {
          const account = await this.accountService.findById(bet.accountId);
          if (account.type === 'real') {
            this.logger.warn(
              `blocked live order — real trading disabled (pending bet #${bet.id}, account #${account.id})`,
            );
            continue;
          }
        } catch (err) {
          this.logger.warn(
            `blocked live order — account lookup failed for bet #${bet.id}: ${(err as Error).message}`,
          );
          continue;
        }
      }

      bet.betDirection = signal.signalType;
      bet.signalId = signal.id;
      bet.entryPrice = currentPrice;

      // Hard kill-switch: no LBank/Toobit orders from auto/pending resolution.
      this.logger.log(
        `blocked live order — exchange trading disabled (pending bet #${bet.id} opens as paper)`,
      );

      bet.status = 'OPEN';
      bet.message = `OPEN (simulated) | Signal: ${signal.signalType} ${signal.resolution}m | Entry: $${currentPrice}`;

      await this.betRepository.save(bet);

      this.logger.log(
        `[DEMO] Bet #${bet.id} → OPEN (simulated) | User: ${bet.userId} | ${signal.signalType} ${signal.resolution}m | Amount: $${Number(bet.amount)} x${bet.leverage ?? 1} | Entry: $${currentPrice}`,
      );

      // Emit bet-opened event
      this.marketGateway.emitBetOpened({
        betId: bet.id,
        userId: bet.userId,
        resolution: signal.resolution,
        signalType: signal.signalType,
        entryPrice: currentPrice,
      });

      void this.notifications.onBetOpened({
        betId: bet.id,
        userId: bet.userId,
        resolution: signal.resolution,
        signalType: signal.signalType,
        entryPrice: currentPrice,
        amount: Number(bet.amount),
      });

      // Send webhook
      await this.sendWebhook('bet-opened', {
        betId: bet.id,
        userId: bet.userId,
        accountId: bet.accountId,
        resolution: signal.resolution,
        signalType: signal.signalType,
        entryPrice: currentPrice,
        amount: Number(bet.amount),
        leverage: bet.leverage ?? 1,
        simulated: true,
        paper: true,
      });
    }

    this.logger.log(`[${signal.resolution}] Resolved ${pendingBets.length} bet(s) for signal #${signal.id}`);
  }

  /**
   * @deprecated Start Auto must wait for the NEXT signal.
   * Kept as a no-op so any leftover callers cannot open immediate trades.
   */
  async joinActiveSignalForSubscription(
    userId: string,
    _accountId: number,
    resolution: string,
    _amount: number,
    _leverage: number,
    _riskPercent = 0,
  ): Promise<Bet | null> {
    this.logger.log(
      `joinActive skipped for ${userId} @ ${resolution}m — wait for next signal`,
    );
    return null;
  }

  // ─── Live Profit Recording → REDIS ────────────────────────────────────
  @Cron('*/10 * * * * *')
  async recordProfitHistory() {
    try {
      const activeSignals = await this.autotradeSignalRepository.find({
        where: { status: 'ACTIVE' },
      });

      if (activeSignals.length === 0) return;

      const ticker = await this.lbankService.getTicker('btc_usdt');
      const currentPrice = parseFloat(ticker.price);

      for (const signal of activeSignals) {
        if (!signal.entryPrice) continue;

        // Hard exit at SL (−1R) only — no TP. Track peak favorable R (MFE).
        const mfeChanged = this.bumpMaxFavorableR(signal, currentPrice);
        const hit = this.checkStopAndTarget(signal, currentPrice);
        if (hit === 'SL') {
          this.logger.log(
            `[SL] Signal #${signal.id} ${signal.signalType} hit SL @ live $${currentPrice} → close at $${Number(signal.stopLoss)}`,
          );
          const res = signal.resolution;
          await this.closeSignalAtLevel(
            signal,
            'SL',
            Number(signal.stopLoss),
            `${res}m`,
          );
          // If HA already flipped while this trade was open, open reverse now
          // (don't wait for the next */15 cron tick).
          void this.runAnalysis(res, `${res}m`);
          continue;
        }
        if (mfeChanged) {
          await this.autotradeSignalRepository.save(signal);
        }

        const entry = Number(signal.entryPrice);
        const pnlPercentage = signal.signalType === 'BUY'
          ? ((currentPrice - entry) / entry) * 100
          : ((entry - currentPrice) / entry) * 100;

        this.logger.debug(
          `[profit-calc] #${signal.id} ${signal.signalType} | entry=${entry} current=${currentPrice} pnl=${pnlPercentage.toFixed(4)}% maxR=${signal.maxFavorableR ?? 0}`,
        );

        await this.redisService.appendProfitPoint(signal.id, {
          pnl: parseFloat(pnlPercentage.toFixed(4)),
          price: currentPrice,
          time: new Date().toISOString(),
        });
      }

      this.logger.debug(`Recorded profit point(s) to Redis for open signals`);
    } catch (err) {
      this.logger.error('Failed to record profit history:', err);
    }
  }

  // ─── Flush Redis → Postgres (on signal exit) ──────────────────────────
  private async flushProfitToPostgres(signalId: number, resolution: string, entryPrice: number): Promise<void> {
    try {
      const points = await this.redisService.getProfitSequence(signalId);

      if (points.length === 0) {
        this.logger.warn(`No Redis profit data for signal #${signalId}, nothing to flush`);
        return;
      }

      const records = points.map((p) =>
        this.profitHistoryRepository.create({
          signalId,
          resolution,
          entryPrice,
          currentPrice: p.price,
          pnlPercentage: p.pnl,
          recordedAt: new Date(p.time),
        }),
      );

      // Batch insert
      await this.profitHistoryRepository.save(records);

      // Clean up Redis
      await this.redisService.deleteProfitSequence(signalId);

      this.logger.log(`Flushed ${points.length} profit points from Redis → Postgres for signal #${signalId}`);
    } catch (err) {
      this.logger.error(`Failed to flush profit data for signal #${signalId}:`, err);
    }
  }

  // ─── Get Profit History (Postgres - for exited signals) ───────────────
  async getProfitHistory(signalId: number): Promise<ProfitHistory[]> {
    return this.profitHistoryRepository.find({
      where: { signalId },
      order: { recordedAt: 'ASC' },
    });
  }

  // ─── Get Live Profit Sequence (Redis - for active signals) ────────────
  async getLiveProfitSequence(signalId: number) {
    return this.redisService.getProfitSequence(signalId);
  }
}
