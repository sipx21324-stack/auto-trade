import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { LBankService } from '../lbank/lbank.service';
import { MarketGateway } from '../lbank/market.gateway';
import { RedisService } from '../redis/redis.service';
import { AccountService } from '../account/account.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutotradeSignal } from './autotrade-signal.entity';
import { Bet } from './bet.entity';
import { ProfitHistory } from './profit-history.entity';

interface HeikinAshiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

const RESOLUTIONS = [
  { value: '1', label: '1m' },
  { value: '5', label: '5m' },
  { value: '30', label: '30m' },
];

@Injectable()
export class AutotradeService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AutotradeService.name);

  private readonly webhookUrl = process.env.WEBHOOK_URL || '';

  constructor(
    private readonly lbankService: LBankService,
    private readonly marketGateway: MarketGateway,
    private readonly redisService: RedisService,
    private readonly accountService: AccountService,
    @InjectRepository(AutotradeSignal)
    private readonly autotradeSignalRepository: Repository<AutotradeSignal>,
    @InjectRepository(Bet)
    private readonly betRepository: Repository<Bet>,
    @InjectRepository(ProfitHistory)
    private readonly profitHistoryRepository: Repository<ProfitHistory>,
  ) {}

  // ─── Bootstrap ────────────────────────────────────────────────────────
  async onApplicationBootstrap() {
    this.logger.log('Bootstrap: seeding historical signals…');
    const symbol = 'btc_usdt';

    for (const res of RESOLUTIONS) {
      try {
        await this.profitHistoryRepository.delete({ resolution: res.value });
        await this.autotradeSignalRepository.delete({ resolution: res.value });
        this.logger.log(`[${res.label}] Cleared old data.`);

        const klines = await this.lbankService.getKlines(symbol, res.value, 100);
        if (klines.length < 3) {
          this.logger.warn(`[${res.label}] Not enough klines, skipping.`);
          continue;
        }

        const haCandles = this.calculateHeikinAshi(klines);
        const saved = await this.seedHistoricalSignals(haCandles, klines, symbol, res.value);
        this.logger.log(`[${res.label}] Seeded ${saved} historical signals.`);
      } catch (error) {
        this.logger.error(`[${res.label}] Bootstrap failed: ${(error as Error).message}`);
      }
    }
  }

  // ─── Cron Jobs ────────────────────────────────────────────────────────
  @Cron(CronExpression.EVERY_MINUTE)
  async handleCron1m() {
    await this.runAnalysis('1', '1m');
  }

  @Cron('0 */5 * * * *')
  async handleCron5m() {
    await this.runAnalysis('5', '5m');
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleCron30m() {
    await this.runAnalysis('30', '30m');
  }

  // ─── Forming Candle Monitor (every 15s) ────────────────────────────
  @Cron('*/15 * * * * *')
  async monitorFormingCandles() {
    const symbol = 'btc_usdt';
    const watchResolutions = [
      { value: '5', label: '5m', ttlSec: 5 * 60 },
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

        const formingIsGreen = forming.close > forming.open;
        const formingIsRed = forming.close < forming.open;
        const closedIsGreen = lastClosed.close > lastClosed.open;
        const closedIsRed = lastClosed.close < lastClosed.open;

        const colorDiffers =
          (formingIsGreen && closedIsRed) || (formingIsRed && closedIsGreen);

        if (!colorDiffers) continue;

        const alarmDirection = formingIsGreen ? 'BUY' : 'SELL';
        const candleTime = new Date(forming.time).toISOString();

        // Dedup: check Redis if we already fired alarm for this candle
        const alarmKey = `alarm:${res.value}:${candleTime}`;
        const alreadyFired = await this.redisService.get(alarmKey);
        if (alreadyFired) continue;

        // Mark alarm as fired in Redis (TTL = resolution duration)
        await this.redisService.set(alarmKey, '1', res.ttlSec);

        const ticker = await this.lbankService.getTicker(symbol);
        const currentPrice = parseFloat(ticker.price);

        this.logger.warn(
          `[${res.label}] ALARM: HA color changing to ${alarmDirection} (forming candle, not yet closed) | price: $${currentPrice}`,
        );

        // Emit Socket.IO event
        this.marketGateway.emitAlarm({
          resolution: res.value,
          signalType: alarmDirection,
          price: currentPrice,
          timestamp: new Date().toISOString(),
          candleTime,
        });

        // Send webhook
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

  // ─── Core Signal Logic ────────────────────────────────────────────────
  private async processSignal(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
    label: string,
  ) {
    const lastClosedIndex = haCandles.length - 2;
    const prevClosedIndex = haCandles.length - 3;

    if (lastClosedIndex < 1 || prevClosedIndex < 0) {
      this.logger.warn(`[${label}] Not enough closed candles.`);
      return;
    }

    const lastClosed = haCandles[lastClosedIndex];
    const prevClosed = haCandles[prevClosedIndex];

    const lastIsGreen = lastClosed.close > lastClosed.open;
    const lastIsRed = lastClosed.close < lastClosed.open;
    const prevIsGreen = prevClosed.close > prevClosed.open;
    const prevIsRed = prevClosed.close < prevClosed.open;

    const colorChanged =
      (lastIsGreen && prevIsRed) || (lastIsRed && prevIsGreen);

    if (!colorChanged) {
      this.logger.debug(`[${label}] No color change — last: ${lastIsGreen ? 'GREEN' : 'RED'}, prev: ${prevIsGreen ? 'GREEN' : 'RED'}`);
      return;
    }

    const newDirection = lastIsGreen ? 'BUY' : 'SELL';

    const candleTime = new Date(lastClosed.time);
    const duplicateSignal = await this.autotradeSignalRepository.findOne({
      where: { resolution, timestamp: candleTime },
    });

    if (duplicateSignal) {
      this.logger.debug(`[${label}] Signal already exists for candle ${candleTime.toISOString()}, skipping.`);
      return;
    }

    this.logger.log(`[${label}] Color changed: ${prevIsGreen ? 'GREEN' : 'RED'} → ${lastIsGreen ? 'GREEN' : 'RED'} = ${newDirection}`);

    // Close existing ACTIVE signal → flush Redis to Postgres
    await this.closeActiveSignals(resolution, newDirection, label);

    const rawCandle = rawKlines[lastClosedIndex];
    const tradeParams = this.computeTradeParams(lastClosed, newDirection, rawCandle);

    const signal = this.autotradeSignalRepository.create({
      symbol,
      signalType: newDirection,
      timestamp: candleTime,
      candleData: lastClosed,
      status: 'ACTIVE',
      message: `HA color change: ${prevIsGreen ? 'GREEN' : 'RED'} → ${lastIsGreen ? 'GREEN' : 'RED'} (closed candle)`,
      resolution,
      ...tradeParams,
    });

    await this.autotradeSignalRepository.save(signal);
    this.logger.log(
      `[${label}] NEW ${newDirection} signal #${signal.id} | Entry: ${tradeParams.entryPrice} | SL: ${tradeParams.stopLoss} | TP: ${tradeParams.takeProfit}`,
    );

    // Emit signal-confirmed event
    this.marketGateway.emitSignalConfirmed({
      signalId: signal.id,
      resolution,
      signalType: newDirection,
      entryPrice: tradeParams.entryPrice,
    });

    // Send webhook
    await this.sendWebhook('confirmed', {
      signalId: signal.id,
      resolution,
      signalType: newDirection,
      entryPrice: tradeParams.entryPrice,
      stopLoss: tradeParams.stopLoss,
      takeProfit: tradeParams.takeProfit,
      timestamp: new Date().toISOString(),
    });

    // Record initial profit point immediately (pnl = 0% at entry)
    try {
      await this.redisService.appendProfitPoint(signal.id, {
        pnl: 0,
        price: tradeParams.entryPrice,
        time: new Date().toISOString(),
      });
      this.logger.log(`[${label}] First profit point recorded in Redis for signal #${signal.id}`);
    } catch (err) {
      this.logger.warn(`[${label}] Failed to record initial profit point: ${(err as Error).message}`);
    }

    await this.resolvePendingBets(signal);
  }

  // ─── Close Active Signals ─────────────────────────────────────────────
  private async closeActiveSignals(resolution: string, newDirection: string, label: string) {
    const activeSignals = await this.autotradeSignalRepository.find({
      where: { resolution, status: 'ACTIVE' },
    });

    for (const signal of activeSignals) {
      const ticker = await this.lbankService.getTicker('btc_usdt');
      const currentPrice = parseFloat(ticker.price);

      const entry = Number(signal.entryPrice);
      const pnlPercentage = signal.signalType === 'BUY'
        ? ((currentPrice - entry) / entry) * 100
        : ((entry - currentPrice) / entry) * 100;

      // Flush Redis → Postgres before marking as EXITED
      await this.flushProfitToPostgres(signal.id, signal.resolution, entry);

      signal.status = 'EXITED';
      signal.exitPrice = currentPrice;
      signal.exitedAt = new Date();
      signal.pnlPercentage = parseFloat(pnlPercentage.toFixed(2));
      signal.message = `EXITED by ${newDirection} signal | Entry: $${entry} → Exit: $${currentPrice} (${pnlPercentage >= 0 ? '+' : ''}${pnlPercentage.toFixed(2)}%)`;

      await this.autotradeSignalRepository.save(signal);
      this.logger.log(`[${label}] CLOSED signal #${signal.id} (${signal.signalType}) → ${signal.message}`);

      await this.closeAssociatedBets(signal.id, currentPrice);
    }
  }

  // ─── Close Associated Bets ────────────────────────────────────────────
  private async closeAssociatedBets(signalId: number, currentPrice: number) {
    const openBets = await this.betRepository.find({
      where: { signalId, status: 'OPEN' },
    });

    for (const bet of openBets) {
      const entryPrice = Number(bet.entryPrice);
      const leverage = bet.leverage ?? 1;
      const pnlPct = bet.betDirection === 'BUY'
        ? ((currentPrice - entryPrice) / entryPrice) * 100 * leverage
        : ((entryPrice - currentPrice) / entryPrice) * 100 * leverage;

      bet.status = pnlPct >= 0 ? 'WON' : 'LOST';
      bet.resultPrice = currentPrice;
      bet.pnlPercentage = parseFloat(pnlPct.toFixed(2));
      bet.message = `CLOSED by signal exit | Entry: $${entryPrice} → Close: $${currentPrice} (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;

      await this.betRepository.save(bet);
      this.logger.log(`Bet #${bet.id} → ${bet.status}: ${bet.message}`);

      // Resolve payout: unfreeze + pay out to account
      if (bet.accountId != null && bet.frozenAmount != null) {
        await this.accountService.resolvePayout(bet.accountId, Number(bet.frozenAmount), pnlPct);
        this.logger.log(`Payout resolved for bet #${bet.id}: frozen $${Number(bet.frozenAmount).toLocaleString()}, PnL ${pnlPct.toFixed(2)}%`);
      }
    }
  }

  // ─── Trade Parameters ─────────────────────────────────────────────────
  private computeTradeParams(
    candle: HeikinAshiCandle,
    signalType: string,
    rawCandle?: { open: number; high: number; low: number; close: number },
  ) {
    const entryPrice = rawCandle ? rawCandle.close : candle.close;

    const slBuffer = Math.abs(candle.high - candle.low) * 0.25;
    const stopLoss = signalType === 'BUY'
      ? candle.low - slBuffer
      : candle.high + slBuffer;

    const risk = Math.abs(entryPrice - stopLoss);
    const takeProfit = signalType === 'BUY'
      ? entryPrice + risk * 2
      : entryPrice - risk * 2;

    const riskRewardRatio = risk > 0 ? parseFloat((Math.abs(takeProfit - entryPrice) / risk).toFixed(2)) : 0;

    return { entryPrice, stopLoss, takeProfit, riskRewardRatio };
  }

  // ─── Historical Seeding ───────────────────────────────────────────────
  private async seedHistoricalSignals(
    haCandles: HeikinAshiCandle[],
    rawKlines: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>,
    symbol: string,
    resolution: string,
  ): Promise<number> {
    // Collect signal definitions with their raw kline indices
    interface SignalDraft {
      signal: Partial<AutotradeSignal>;
      entryIndex: number;
      exitIndex: number | null;
    }
    const drafts: SignalDraft[] = [];
    let lastSignalDirection: string | null = null;

    for (let i = 1; i < haCandles.length - 1; i++) {
      const prev = haCandles[i - 1];
      const curr = haCandles[i];

      const prevIsGreen = prev.close > prev.open;
      const prevIsRed = prev.close < prev.open;
      const currIsGreen = curr.close > curr.open;
      const currIsRed = curr.close < curr.open;

      const colorChanged =
        (currIsGreen && prevIsRed) || (currIsRed && prevIsGreen);

      if (!colorChanged) continue;

      const direction = currIsGreen ? 'BUY' : 'SELL';
      if (direction === lastSignalDirection) continue;

      const rawCandle = rawKlines[i];
      const tradeParams = this.computeTradeParams(curr, direction, rawCandle);

      // Close previous signal: set its exitIndex
      if (drafts.length > 0) {
        const prevDraft = drafts[drafts.length - 1];
        prevDraft.exitIndex = i;
        const exitPrice = rawCandle ? rawCandle.close : curr.close;
        const entry = Number(prevDraft.signal.entryPrice);
        const pnlPct = prevDraft.signal.signalType === 'BUY'
          ? ((exitPrice - entry) / entry) * 100
          : ((entry - exitPrice) / entry) * 100;

        prevDraft.signal.status = 'EXITED';
        prevDraft.signal.exitPrice = exitPrice;
        prevDraft.signal.exitedAt = new Date(curr.time);
        prevDraft.signal.pnlPercentage = parseFloat(pnlPct.toFixed(2));
        prevDraft.signal.message = `EXITED by ${direction} signal | ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`;
      }

      drafts.push({
        signal: {
          symbol,
          signalType: direction,
          timestamp: new Date(curr.time),
          candleData: curr,
          status: 'ACTIVE',
          message: `HA color change: ${prevIsGreen ? 'GREEN' : 'RED'} → ${currIsGreen ? 'GREEN' : 'RED'} (historical)`,
          resolution,
          ...tradeParams,
        },
        entryIndex: i,
        exitIndex: null,
      });

      lastSignalDirection = direction;
    }

    if (drafts.length === 0) return 0;

    // Save all signals to DB (in order so IDs are sequential)
    const savedSignals = await this.autotradeSignalRepository.save(
      drafts.map((d) => this.autotradeSignalRepository.create(d.signal)),
    );

    // Generate profit history for each signal using raw klines
    let totalProfitPoints = 0;
    for (let si = 0; si < drafts.length; si++) {
      const draft = drafts[si];
      const savedSignal = savedSignals[si];
      const entryPrice = Number(savedSignal.entryPrice);

      // Use raw klines from entry to exit (or last kline if still active)
      const endIndex = draft.exitIndex !== null ? draft.exitIndex : rawKlines.length - 1;
      const profitRecords: Partial<ProfitHistory>[] = [];

      for (let ki = draft.entryIndex; ki <= endIndex; ki++) {
        const kline = rawKlines[ki];
        const closePrice = kline.close;
        const pnlPct = savedSignal.signalType === 'BUY'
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

      // Ensure last point reflects exit price exactly
      if (draft.exitIndex !== null && savedSignal.exitPrice) {
        const exitPnl = savedSignal.signalType === 'BUY'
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
        // Insert in batches of 50
        for (let b = 0; b < profitRecords.length; b += 50) {
          const batch = profitRecords.slice(b, b + 50);
          await this.profitHistoryRepository.save(
            batch.map((r) => this.profitHistoryRepository.create(r)),
          );
        }
        totalProfitPoints += profitRecords.length;
      }
    }

    this.logger.log(`[${resolution}] Seeded ${drafts.length} signals with ${totalProfitPoints} profit points`);
    return drafts.length;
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
      bet.betDirection = signal.signalType;
      bet.signalId = signal.id;
      bet.entryPrice = currentPrice;

      const orderResult = await this.lbankService.placeMarketOrder(
        'btc_usdt',
        signal.signalType === 'BUY' ? 'buy' : 'sell',
        Number(bet.amount) / currentPrice,
      );

      bet.status = 'OPEN';
      bet.message = orderResult
        ? `OPEN | Signal: ${signal.signalType} ${signal.resolution}m | LBank orderId: ${orderResult.orderId} | Entry: $${currentPrice}`
        : `OPEN (simulated) | Signal: ${signal.signalType} ${signal.resolution}m | Entry: $${currentPrice}`;

      await this.betRepository.save(bet);

      if (orderResult) {
        this.logger.log(`Bet #${bet.id} → ${bet.status}: ${bet.message}`);
      } else {
        this.logger.log(
          `[DEMO] Bet #${bet.id} → OPEN (simulated) | User: ${bet.userId} | ${signal.signalType} ${signal.resolution}m | Amount: $${Number(bet.amount)} x${bet.leverage ?? 1} | Entry: $${currentPrice}`,
        );
      }

      // Emit bet-opened event
      this.marketGateway.emitBetOpened({
        betId: bet.id,
        userId: bet.userId,
        resolution: signal.resolution,
        signalType: signal.signalType,
        entryPrice: currentPrice,
      });

      // Send webhook
      await this.sendWebhook('bet-opened', {
        betId: bet.id,
        userId: bet.userId,
        resolution: signal.resolution,
        signalType: signal.signalType,
        entryPrice: currentPrice,
        amount: Number(bet.amount),
        leverage: bet.leverage ?? 1,
        simulated: !orderResult,
      });
    }

    this.logger.log(`[${signal.resolution}] Resolved ${pendingBets.length} bet(s) for signal #${signal.id}`);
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

        const entry = Number(signal.entryPrice);
        const pnlPercentage = signal.signalType === 'BUY'
          ? ((currentPrice - entry) / entry) * 100
          : ((entry - currentPrice) / entry) * 100;

        // Debug: log every calculation
        this.logger.debug(
          `[profit-calc] #${signal.id} ${signal.signalType} | entry=${entry} current=${currentPrice} pnl=${pnlPercentage.toFixed(4)}%`,
        );

        await this.redisService.appendProfitPoint(signal.id, {
          pnl: parseFloat(pnlPercentage.toFixed(4)),
          price: currentPrice,
          time: new Date().toISOString(),
        });
      }

      this.logger.debug(`Recorded ${activeSignals.length} profit point(s) to Redis`);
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
