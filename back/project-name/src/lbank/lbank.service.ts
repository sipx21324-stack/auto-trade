import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebSocket } from 'ws';
import axios, { type AxiosInstance } from 'axios';
import { LBankConfig } from './lbank.config';
import { Candle } from './candle.entity';

export type Ticker = {
  symbol: string;
  price: string;
  high: string;
  low: string;
  change: string;
  vol: string;
  turnover: string;
  timestamp: number;
};

export type TickMessage = {
  symbol: string;
  price: string;
  ts: number;
};

/** Never inherit process HTTP(S)_PROXY — Cursor sandbox proxy breaks LBank REST. */
const http: AxiosInstance = axios.create({
  timeout: 20_000,
  proxy: false,
});

@Injectable()
export class LBankService implements OnModuleDestroy, OnModuleInit {
  private readonly logger = new Logger(LBankService.name);
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private connectStartedAt = 0;
  private wsUrlIndex = 0;
  private subscribers = new Set<(msg: TickMessage) => void>();
  private subscribedPairs = new Set<string>();
  // Last price seen from the live WS feed, used as a fallback when the
  // LBank REST ticker is unavailable (it frequently rate-limits / drops).
  private lastPrice = new Map<string, number>();
  private lastPriceTime = new Map<string, number>();

  constructor(
    @InjectRepository(Candle)
    private readonly candleRepo: Repository<Candle>,
  ) {}

  async onModuleInit() {
    try {
      await this.purgeCorruptCandles();
    } catch (err) {
      this.logger.warn(
        `Corrupt candle purge skipped: ${(err as Error).message}`,
      );
    }
  }

  /** REST: fetch 24h ticker for a symbol (public endpoint). */
  async getTicker(symbol = 'btc_usdt'): Promise<Ticker> {
    // Fast path: if WS price is fresh enough (< 30s old), skip REST entirely.
    const wsPrice = this.lastPrice.get(symbol);
    const wsTime = this.lastPriceTime.get(symbol) ?? 0;
    const wsAge = Date.now() - wsTime;

    if (wsPrice != null && wsAge < 30_000) {
      this.refreshTickerAsync(symbol).catch(() => {});
      return {
        symbol,
        price: String(wsPrice),
        high: String(wsPrice),
        low: String(wsPrice),
        change: '0',
        vol: '0',
        turnover: '0',
        timestamp: Date.now(),
      };
    }

    // WS price missing or stale — try REST.
    if (wsPrice != null) {
      this.logger.warn(`WS price stale for ${symbol} (${(wsAge / 1000).toFixed(0)}s old), trying REST`);
    }
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const row = await this.fetchRestTickerRow(symbol);
        if (!row) throw new Error(`No ticker for ${symbol}`);
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) {
          this.lastPrice.set(symbol, price);
          this.lastPriceTime.set(symbol, Date.now());
        }
        this.logger.log(`LBank REST ticker for ${symbol}: ${price}`);
        return {
          symbol: row.symbol,
          price: row.ticker.latest,
          high: row.ticker.high,
          low: row.ticker.low,
          change: row.ticker.change,
          vol: row.ticker.vol,
          turnover: row.ticker.turnover,
          timestamp: row.timestamp,
        };
      } catch (err) {
        lastErr = err;
        this.logger.warn(
          `LBank REST ticker failed for ${symbol} (attempt ${attempt + 1}/2): ${err instanceof Error ? err.message : err}`,
        );
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    // Fallback: latest 1-minute kline close (more granular than hourly).
    try {
      const bars = await this.getKlines(symbol, '1', 1);
      const last = bars[bars.length - 1];
      if (last) {
        const price = last.close;
        this.lastPrice.set(symbol, price);
        this.lastPriceTime.set(symbol, Date.now());
        this.logger.log(`Ticker fallback: using 1m kline close for ${symbol}: ${price}`);
        return {
          symbol,
          price: String(price),
          high: String(price),
          low: String(price),
          change: '0',
          vol: '0',
          turnover: '0',
          timestamp: Date.now(),
        };
      }
    } catch {
      /* fall through */
    }

    // Absolute last resort: return a dummy price so the API never 500s.
    this.logger.error(
      `All ticker methods failed for ${symbol}, returning stale price${lastErr ? `: ${lastErr instanceof Error ? lastErr.message : lastErr}` : ''}`,
    );
    const fallbackPrice = wsPrice ?? 0;
    return {
      symbol,
      price: String(fallbackPrice),
      high: String(fallbackPrice),
      low: String(fallbackPrice),
      change: '0',
      vol: '0',
      turnover: '0',
      timestamp: Date.now(),
    };
  }

  /**
   * LBank wraps the ticker array in `{ data: [...] }`. Older responses were a
   * bare array — accept both so parsing never silently returns undefined.
   */
  private async fetchRestTickerRow(symbol: string): Promise<{
    symbol: string;
    ticker: {
      low: string;
      high: string;
      change: string;
      vol: string;
      turnover: string;
      latest: string;
    };
    timestamp: number;
  } | null> {
    const url = `${LBankConfig.restBaseUrl}/v2/ticker/24hr.do?symbol=${symbol}`;
    const res = await http.get(url, { timeout: 5000 });
    const body = res.data as
      | { data?: Array<any> }
      | Array<any>
      | null
      | undefined;
    const rows = Array.isArray(body) ? body : body?.data;
    return rows?.[0] ?? null;
  }

  /** Background refresh — updates REST ticker data without blocking the caller. */
  private async refreshTickerAsync(symbol: string): Promise<void> {
    try {
      const row = await this.fetchRestTickerRow(symbol);
      if (row) {
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) {
          this.lastPrice.set(symbol, price);
          this.lastPriceTime.set(symbol, Date.now());
        }
      }
    } catch {
      // Silent — we already returned a valid price from WS.
    }
  }

  /** Maps a TradingView resolution to an LBank kline type. */
  private toLBankType(resolution: string): string {
    const map: Record<string, string> = {
      '1': 'minute1',
      '3': 'minute3',
      '5': 'minute5',
      '15': 'minute15',
      '30': 'minute30',
      '60': 'hour1',
      '120': 'hour2',
      '240': 'hour4',
      '360': 'hour6',
      '720': 'hour12',
      '1D': 'day1',
      '1W': 'week1',
      '1M': 'month1',
    };
    return map[resolution] ?? 'minute1';
  }

  /** Seconds per bar for a given TradingView resolution. */
  private secondsPerResolution(resolution: string): number {
    const map: Record<string, number> = {
      '1': 60,
      '3': 180,
      '5': 300,
      '15': 900,
      '30': 1800,
      '60': 3600,
      '120': 7200,
      '240': 14400,
      '360': 21600,
      '720': 43200,
      '1D': 86400,
      '1W': 604800,
      '1M': 2592000,
    };
    return map[resolution] ?? 60;
  }

  /** REST: fetch historical OHLCV candles (TradingView bar format).
   *  Uses DB cache for history, but ALWAYS refreshes the tip from LBank so
   *  the forming + last-closed bars stay live (critical for HA signals). */
  /**
   * REST: fetch historical OHLCV candles (TradingView bar format).
   * `to` is unix seconds (inclusive end). Returns bars with `time` in ms.
   * Always ensures the returned window is gap-filled (contiguous barSec steps).
   */
  async getKlines(
    symbol = 'btc_usdt',
    resolution = '60',
    size = 200,
    to?: number,
  ): Promise<
    Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>
  > {
    const sym = this.sanitizeSymbol(symbol);
    const interval = this.toLBankType(resolution);
    const now = Math.floor(Date.now() / 1000);
    const end = Math.floor(to ?? now);
    const barSec = this.secondsPerResolution(resolution);
    const want = Math.max(1, Math.min(Math.floor(size) || 200, 2000));
    const from = end - want * barSec;

    // 1) Read cache for window
    let cached = await this.candleRepo
      .createQueryBuilder('c')
      .where('c.symbol = :symbol AND c.interval = :interval', {
        symbol: sym,
        interval,
      })
      .andWhere('c.time <= :end AND c.time >= :from', { end, from })
      .orderBy('c.time', 'ASC')
      .getMany();

    const newestCachedSec = cached.length
      ? Number(cached[cached.length - 1].time)
      : 0;
    const currentBarOpen = Math.floor(end / barSec) * barSec;
    const tipStale = newestCachedSec < currentBarOpen - barSec; // allow forming bar lag 1
    const expectedBars = Math.floor((Math.min(end, currentBarOpen) - from) / barSec) + 1;
    const thinCache = cached.length < Math.max(3, Math.floor(expectedBars * 0.95));
    const gapCount = this.countBarGaps(
      cached.map((c) => Number(c.time)),
      barSec,
    );

    // Refill from LBank whenever thin, gappy, or tip is stale
    if (thinCache || tipStale || gapCount > 0 || cached.length === 0) {
      this.logger.log(
        `klines fetch ${sym}/${interval} from LBank (thin=${thinCache} tipStale=${tipStale} gaps=${gapCount} cached=${cached.length}/${expectedBars})`,
      );
      try {
        // LBank `time` = window start; pull a full page covering [from, end]
        await this.fetchAndUpsertKlines(sym, interval, want + 5, from);
        // If still short (exchange holes / pagination), page forward in chunks
        cached = await this.candleRepo
          .createQueryBuilder('c')
          .where('c.symbol = :symbol AND c.interval = :interval', {
            symbol: sym,
            interval,
          })
          .andWhere('c.time <= :end AND c.time >= :from', { end, from })
          .orderBy('c.time', 'ASC')
          .getMany();
        if (
          this.countBarGaps(
            cached.map((c) => Number(c.time)),
            barSec,
          ) > 0 ||
          cached.length < Math.floor(expectedBars * 0.9)
        ) {
          await this.backfillWindowChunks(sym, interval, from, end, barSec);
        }
      } catch (err) {
        if (cached.length) {
          this.logger.warn(
            `klines fetch failed, serving gap-filled cache: ${err instanceof Error ? err.message : err}`,
          );
        } else {
          throw err;
        }
      }
    } else {
      // Dense cache — still refresh the tip so forming OHLC stays live
      const tipFrom = currentBarOpen - barSec * 8;
      try {
        await this.fetchAndUpsertKlines(sym, interval, 12, tipFrom);
      } catch {
        /* keep cache */
      }
    }

    const fresh = await this.candleRepo
      .createQueryBuilder('c')
      .where('c.symbol = :symbol AND c.interval = :interval', {
        symbol: sym,
        interval,
      })
      .andWhere('c.time <= :end AND c.time >= :from', { end, from })
      .orderBy('c.time', 'ASC')
      .getMany();

    const bars = fresh.map((c) => this.toBar(c));
    let filled = this.fillBarGaps(bars, barSec * 1000);
    // Persist synthetic fills so the next read is contiguous
    if (filled.length > bars.length) {
      await this.persistSyntheticBars(sym, interval, bars, filled, barSec);
    }
    // If REST tip is still behind wall-clock but WS has a live price, extend
    // bars to "now" so the chart doesn't jump when the socket takes over.
    filled = this.extendTipWithLivePrice(sym, filled, barSec * 1000, end);
    return filled.slice(-want);
  }

  /**
   * When candle cache lags (REST outage) but WS price is fresh, synthesize
   * intermediate bars up to the current period so TradingView has no hole.
   */
  private extendTipWithLivePrice(
    symbol: string,
    bars: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    barMs: number,
    endSec: number,
  ): typeof bars {
    if (!bars.length || !(barMs > 0)) return bars;
    const live = this.lastPrice.get(symbol);
    const liveAt = this.lastPriceTime.get(symbol) ?? 0;
    if (live == null || !Number.isFinite(live) || Date.now() - liveAt > 60_000) {
      return bars;
    }

    const tipOpenMs = Math.floor((endSec * 1000) / barMs) * barMs;
    const last = bars[bars.length - 1];
    if (last.time >= tipOpenMs) {
      // Same forming bar — just refresh close toward live price
      const high = Math.max(last.high, live);
      const low = Math.min(last.low, live);
      return [
        ...bars.slice(0, -1),
        { ...last, high, low, close: live },
      ];
    }

    const out = [...bars];
    let t = last.time + barMs;
    let prevClose = last.close;
    let guard = 0;
    while (t < tipOpenMs && guard < 500) {
      out.push({
        time: t,
        open: prevClose,
        high: Math.max(prevClose, live),
        low: Math.min(prevClose, live),
        close: live,
        volume: 0,
      });
      prevClose = live;
      t += barMs;
      guard += 1;
    }
    // Forming tip bar
    out.push({
      time: tipOpenMs,
      open: prevClose,
      high: Math.max(prevClose, live),
      low: Math.min(prevClose, live),
      close: live,
      volume: 0,
    });
    return out;
  }

  /** Strip query junk so "btc_usdt&resolution=5" never becomes a cache key. */
  sanitizeSymbol(symbol: string): string {
    const raw = String(symbol ?? '')
      .trim()
      .toLowerCase()
      .split(/[?&#]/)[0]
      .replace(/[^a-z0-9_]/g, '');
    return raw || 'btc_usdt';
  }

  private countBarGaps(timesSec: number[], barSec: number): number {
    if (timesSec.length < 2) return 0;
    let gaps = 0;
    for (let i = 1; i < timesSec.length; i++) {
      const d = timesSec[i] - timesSec[i - 1];
      if (d !== barSec) gaps += Math.max(0, Math.floor(d / barSec) - 1);
    }
    return gaps;
  }

  /** Walk the window in chunks and upsert from LBank to reduce holes. */
  private async backfillWindowChunks(
    symbol: string,
    interval: string,
    fromSec: number,
    endSec: number,
    barSec: number,
  ): Promise<void> {
    const chunkBars = 200;
    let cursor = fromSec;
    let guard = 0;
    while (cursor < endSec && guard < 30) {
      guard += 1;
      try {
        await this.fetchAndUpsertKlines(symbol, interval, chunkBars, cursor);
      } catch (err) {
        this.logger.warn(
          `backfill chunk failed ${symbol}/${interval} @${cursor}: ${(err as Error).message}`,
        );
      }
      cursor += chunkBars * barSec;
    }
  }

  /**
   * Insert flat synthetic candles for missing timestamps so charts don't jump.
   * OHLC = previous close, volume = 0.
   */
  fillBarGaps(
    bars: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    barMs: number,
  ): Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> {
    if (bars.length === 0 || !(barMs > 0)) return bars;
    const sorted = [...bars].sort((a, b) => a.time - b.time);
    const out: typeof bars = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = out[out.length - 1];
      const next = sorted[i];
      let t = prev.time + barMs;
      // Cap synthetic inserts per jump (avoid huge historical holes exploding memory)
      let filled = 0;
      const maxFill = 500;
      while (t < next.time - barMs / 2 && filled < maxFill) {
        out.push({
          time: t,
          open: prev.close,
          high: prev.close,
          low: prev.close,
          close: prev.close,
          volume: 0,
        });
        t += barMs;
        filled += 1;
      }
      out.push(next);
    }
    return out;
  }

  private async persistSyntheticBars(
    symbol: string,
    interval: string,
    original: Array<{ time: number }>,
    filled: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    barSec: number,
  ): Promise<void> {
    const have = new Set(original.map((b) => b.time));
    const synth = filled
      .filter((b) => !have.has(b.time) && b.volume === 0)
      .map((b) => ({
        symbol,
        interval,
        time: Math.floor(b.time / 1000),
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: 0,
      }));
    if (!synth.length) return;
    // Only persist reasonable bursts
    if (synth.length > 2000) return;
    try {
      await this.candleRepo
        .createQueryBuilder()
        .insert()
        .into(Candle)
        .values(synth)
        .orIgnore()
        .execute();
      this.logger.log(
        `persisted ${synth.length} synthetic ${interval} bars for ${symbol} (barSec=${barSec})`,
      );
    } catch (err) {
      this.logger.warn(
        `synthetic persist failed: ${(err as Error).message}`,
      );
    }
  }

  /** One-shot cleanup of bad cache keys like "btc_usdt&resolution=5". */
  async purgeCorruptCandles(): Promise<number> {
    const result = await this.candleRepo
      .createQueryBuilder()
      .delete()
      .from(Candle)
      .where(`symbol LIKE '%&%' OR symbol LIKE '%resolution%' OR symbol LIKE '%?%'`)
      .execute();
    const n = result.affected ?? 0;
    if (n > 0) {
      this.logger.warn(`Purged ${n} corrupt candle row(s)`);
    }
    return n;
  }

  /**
   * Paginate backwards through LBank / candle cache until `size` bars are collected.
   * Used by history reseed for week/month/year windows that exceed a single REST page.
   */
  async getKlinesDeep(
    symbol = 'btc_usdt',
    resolution = '5',
    size = 200,
  ): Promise<
    Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>
  > {
    const target = Math.max(3, Math.floor(size));
    const chunk = 1000;
    if (target <= chunk) {
      return this.getKlines(symbol, resolution, target);
    }

    const sym = this.sanitizeSymbol(symbol);
    const interval = this.toLBankType(resolution);
    const barSec = this.secondsPerResolution(resolution);
    const byTime = new Map<
      number,
      {
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
      }
    >();
    let cursorSec = Math.floor(Date.now() / 1000);
    let guard = 0;
    const maxPages = Math.min(300, Math.ceil(target / chunk) + 30);

    while (byTime.size < target && guard < maxPages) {
      guard += 1;
      const need = Math.min(chunk, target - byTime.size + 10);
      const pageFrom = cursorSec - need * barSec;
      try {
        const page = await this.fetchAndUpsertKlines(
          sym,
          interval,
          need,
          pageFrom,
        );
        if (!page.length) break;
        for (const bar of page) {
          // Only keep bars at/before cursor (pagination window)
          if (bar.time <= cursorSec * 1000) byTime.set(bar.time, bar);
        }
        const oldestMs = Math.min(...page.map((b) => b.time));
        const nextCursor = Math.floor(oldestMs / 1000) - barSec;
        if (nextCursor >= cursorSec) break;
        cursorSec = nextCursor;
        if (page.length < Math.floor(need * 0.25)) break;
      } catch (err) {
        this.logger.warn(
          `getKlinesDeep page failed ${sym}/${interval}: ${(err as Error).message}`,
        );
        // Step back anyway to avoid infinite loop on a bad window
        cursorSec -= need * barSec;
      }
    }

    this.logger.log(
      `getKlinesDeep ${sym}/${interval}: ${byTime.size}/${target} bars in ${guard} page(s)`,
    );

    return Array.from(byTime.values())
      .sort((a, b) => a.time - b.time)
      .slice(-target);
  }

  /** Fetch a window from LBank and upsert OHLC (updates forming bar in place). */
  private async fetchAndUpsertKlines(
    symbol: string,
    interval: string,
    size: number,
    timeFromSec: number,
  ): Promise<
    Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>
  > {
    const sym = this.sanitizeSymbol(symbol);
    const fetchSize = Math.max(1, Math.min(Math.floor(size) || 200, 2000));
    const url = `${LBankConfig.restBaseUrl}/v2/kline.do?symbol=${sym}&size=${fetchSize}&type=${interval}&time=${Math.floor(timeFromSec)}`;
    const res = await http.get(url, { timeout: 20000 });
    const payload = res.data as
      | Array<[number, string | number, string | number, string | number, string | number, string | number]>
      | { result?: string; error_code?: number | string; data?: unknown };
    let rows: Array<
      [number, string | number, string | number, string | number, string | number, string | number]
    >;
    if (Array.isArray(payload)) {
      rows = payload;
    } else if (payload && Array.isArray((payload as { data?: unknown }).data)) {
      rows = (
        payload as {
          data: Array<
            [number, string | number, string | number, string | number, string | number, string | number]
          >;
        }
      ).data;
    } else {
      const code = (payload as { error_code?: number | string })?.error_code;
      throw new Error(
        `No klines for ${sym}${code ? ` (error_code ${code})` : ''}`,
      );
    }
    if (!rows.length) throw new Error(`No klines for ${sym}`);

    const bars = rows
      .map(([ts, open, high, low, close, volume]) => {
        const o = Number(open);
        const c = Number(close);
        let h = Number(high);
        let l = Number(low);
        if (!Number.isFinite(ts) || !Number.isFinite(o) || !Number.isFinite(c)) {
          return null;
        }
        if (!Number.isFinite(h)) h = Math.max(o, c);
        if (!Number.isFinite(l)) l = Math.min(o, c);
        h = Math.max(h, o, c);
        l = Math.min(l, o, c);
        return {
          symbol: sym,
          interval,
          time: Number(ts),
          open: o,
          high: h,
          low: l,
          close: c,
          volume: Number.isFinite(Number(volume)) ? Number(volume) : 0,
        };
      })
      .filter((b): b is NonNullable<typeof b> => b != null)
      .sort((a, b) => a.time - b.time);

    if (!bars.length) throw new Error(`No valid klines for ${sym}`);

    await this.candleRepo
      .createQueryBuilder()
      .insert()
      .into(Candle)
      .values(bars)
      .orUpdate(
        ['open', 'high', 'low', 'close', 'volume'],
        ['symbol', 'interval', 'time'],
      )
      .execute();

    return bars.map((b) => ({
      time: b.time * 1000,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }));
  }

  /** Minimum cached bars required before we trust the DB cache alone. */
  private dbCacheThreshold(_resolution: string): number {
    return 1;
  }

  private clearStaleCache(symbol: string, interval: string) {
    // Best-effort: drop old/incomplete cache for this pair+interval.
    this.candleRepo
      .createQueryBuilder()
      .delete()
      .from(Candle)
      .where('symbol = :symbol AND interval = :interval', { symbol, interval })
      .execute()
      .catch(() => undefined);
  }

  private toBar(c: Candle) {
    return {
      time: Number(c.time) * 1000,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    };
  }

  /**
   * Normalize LBank/cache bars for TradingView:
   * finite OHLC, high≥max(o,c), low≤min(o,c), sorted, deduped, gap-filled.
   */
  normalizeChartBars(
    bars: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>,
    barMs?: number,
  ): Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> {
    const byTime = new Map<
      number,
      {
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
      }
    >();

    for (const b of bars) {
      const time = Number(b.time);
      const open = Number(b.open);
      const close = Number(b.close);
      let high = Number(b.high);
      let low = Number(b.low);
      const volume = Number(b.volume);
      if (
        !Number.isFinite(time) ||
        !Number.isFinite(open) ||
        !Number.isFinite(close) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low)
      ) {
        continue;
      }
      high = Math.max(high, open, close);
      low = Math.min(low, open, close);
      byTime.set(time, {
        time,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(volume) ? volume : 0,
      });
    }

    const sorted = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
    if (barMs && barMs > 0) {
      return this.fillBarGaps(sorted, barMs);
    }
    // Infer step from median delta when possible
    if (sorted.length >= 3) {
      const deltas: number[] = [];
      for (let i = 1; i < sorted.length; i++) {
        const d = sorted[i].time - sorted[i - 1].time;
        if (d > 0) deltas.push(d);
      }
      deltas.sort((a, b) => a - b);
      const median = deltas[Math.floor(deltas.length / 2)];
      if (median > 0) return this.fillBarGaps(sorted, median);
    }
    return sorted;
  }

  /** Subscribe a callback to live tick messages for a symbol. */
  subscribeTick(symbol: string, cb: (msg: TickMessage) => void): () => void {
    this.subscribers.add(cb);
    if (!this.subscribedPairs.has(symbol)) {
      this.subscribedPairs.add(symbol);
      this.ensureConnection();
      this.sendSubscribe(symbol);
    }
    // Start periodic health check if not already running
    if (!this.healthTimer) {
      this.healthTimer = setInterval(() => this.ensureConnection(), 10_000);
    }
    // unsubscribe handler
    return () => {
      this.subscribers.delete(cb);
      if (this.subscribers.size === 0 && this.healthTimer) {
        clearInterval(this.healthTimer);
        this.healthTimer = null;
      }
    };
  }

  private ensureConnection() {
    const rs = this.ws?.readyState;
    const stateName =
      rs === WebSocket.OPEN
        ? 'OPEN'
        : rs === WebSocket.CONNECTING
          ? 'CONNECTING'
          : rs === WebSocket.CLOSING
            ? 'CLOSING'
            : rs === WebSocket.CLOSED
              ? 'CLOSED'
              : 'NO_SOCKET';
    const lastTick = Array.from(this.lastPriceTime.values())[0] ?? 0;
    const tickAge = Date.now() - lastTick;

    if (rs === WebSocket.CONNECTING) {
      const connectingFor = Date.now() - this.connectStartedAt;
      // A hung handshake used to be treated as "healthy" forever, freezing ticks.
      if (connectingFor > 10_000) {
        this.logger.warn(
          `[WS] stuck CONNECTING for ${(connectingFor / 1000).toFixed(0)}s — forcing reconnect`,
        );
        this.forceReconnect();
        return;
      }
      this.logger.debug(
        `[WS] connecting: elapsed=${(connectingFor / 1000).toFixed(0)}s, lastTick=${(tickAge / 1000).toFixed(0)}s ago`,
      );
      return;
    }

    if (rs === WebSocket.OPEN) {
      if (tickAge > 15_000) {
        this.logger.warn(
          `[WS] state=${stateName} but no tick for ${(tickAge / 1000).toFixed(0)}s — forcing reconnect`,
        );
        this.forceReconnect();
        return;
      }
      this.logger.debug(
        `[WS] healthy: state=${stateName}, lastTick=${(tickAge / 1000).toFixed(0)}s ago`,
      );
      return;
    }

    this.logger.warn(
      `[WS] state=${stateName}, lastTick=${(tickAge / 1000).toFixed(0)}s ago — connecting`,
    );
    this.connect();
  }

  private forceReconnect() {
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownSocket();
    // Rotate endpoint after a hung/failed socket so we don't hammer a dead host.
    const urls = LBankConfig.wsUrls;
    this.wsUrlIndex = (this.wsUrlIndex + 1) % urls.length;
    this.connect();
  }

  private teardownSocket() {
    if (!this.ws) return;
    const socket = this.ws;
    this.ws = null;
    try {
      socket.removeAllListeners();
      // `terminate()` on a CONNECTING socket emits an 'error' — swallow it so
      // the Nest process doesn't crash with an unhandled 'error' event.
      socket.on('error', () => undefined);
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.terminate();
      }
    } catch {
      /* ignore */
    }
  }

  private connect() {
    this.teardownSocket();
    this.stopPing();
    const urls = LBankConfig.wsUrls;
    const url = urls[this.wsUrlIndex] ?? LBankConfig.wsUrl;
    this.logger.log(`[WS] Connecting to ${url}`);
    const ws = new WebSocket(url);
    this.ws = ws;
    this.connectStartedAt = Date.now();

    ws.on('open', () => {
      if (this.ws !== ws) return;
      this.logger.log(
        `[WS] Connected (readyState=${ws.readyState}), subscribing to ${[...this.subscribedPairs].join(', ')}`,
      );
      // reconnect-subscribe any pairs we already track
      for (const pair of this.subscribedPairs) this.sendSubscribe(pair);
      this.startPing();
    });

    ws.on('message', (raw) => {
      if (this.ws !== ws) return;
      this.handleMessage(raw.toString());
    });

    ws.on('close', (code, reason) => {
      if (this.ws !== ws) return;
      this.logger.warn(
        `[WS] Closed code=${code} reason=${reason?.toString() ?? 'none'}`,
      );
      this.stopPing();
      this.ws = null;
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      this.logger.error(`[WS] Error: ${err.message}`);
    });

    ws.on('unexpected-response', (_req, res) => {
      this.logger.error(`[WS] Unexpected HTTP response: ${res.statusCode}`);
    });
  }

  private handleMessage(raw: string) {
    // Heartbeat: server sends {ping: <value>}, respond with {pong: <value>}
    if (raw.includes('"ping"')) {
      try {
        const { ping } = JSON.parse(raw);
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ pong: ping, action: 'pong' }));
        }
      } catch {
        /* ignore */
      }
      return;
    }

    try {
      const msg = JSON.parse(raw);

      // LBank V2 format: { SERVER:"V2", tick:{ latest, high, low, vol, ... } }
      // Note: V2 doesn't include pair — assume the first subscribed pair.
      const v2Tick = msg?.tick;
      if (v2Tick && typeof v2Tick.latest !== 'undefined') {
        const pair = [...this.subscribedPairs][0] ?? 'btc_usdt';
        const tickPrice = Number(v2Tick.latest);
        if (tickPrice > 0) {
          const oldPrice = this.lastPrice.get(pair);
          this.lastPrice.set(pair, tickPrice);
          this.lastPriceTime.set(pair, Date.now());
          this.logger.log(`[WS] TICK ${pair}: ${oldPrice} → ${tickPrice}`);
          for (const cb of this.subscribers) cb({
            symbol: pair,
            price: String(tickPrice),
            ts: Date.now(),
          });
        }
        return;
      }

      // Legacy V1 format: { action:"tick", pair, data:{ ticker:{...}, ts } }
      if (msg?.action === 'tick' && msg?.pair) {
        const pair: string = msg.pair;
        const ticker = msg.data?.ticker ?? {};
        const tickPrice = Number(ticker.latest ?? ticker.close ?? 0);
        if (tickPrice > 0) {
          const oldPrice = this.lastPrice.get(pair);
          this.lastPrice.set(pair, tickPrice);
          this.lastPriceTime.set(pair, Date.now());
          this.logger.log(`[WS] TICK ${pair}: ${oldPrice} → ${tickPrice}`);
          for (const cb of this.subscribers) cb({
            symbol: pair,
            price: String(tickPrice),
            ts: msg.data?.ts ?? Date.now(),
          });
        }
        return;
      }

      // Subscription confirmations or other control messages
      this.logger.debug(`[WS] other: ${raw.substring(0, 150)}`);
    } catch {
      this.logger.warn(`[WS] non-JSON: ${raw.substring(0, 150)}`);
    }
  }

  private sendSubscribe(symbol: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      const msg = JSON.stringify({ action: 'subscribe', subscribe: 'tick', pair: symbol });
      this.logger.log(`[WS] Sending subscribe: ${msg}`);
      this.ws.send(msg);
    } else {
      this.logger.warn(`[WS] Cannot subscribe to ${symbol}: readyState=${this.ws?.readyState}`);
    }
  }

  private startPing() {
    this.stopPing();
    // LBank expects client pong within 1 min; send a ping periodically.
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ ping: Date.now() }));
      }
    }, 30_000);
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 5_000);
  }

  /** HmacSHA256 signed spot POST (official LBank v2: MD5→upper → HMAC-SHA256). */
  private async signedSpotPost(
    path: string,
    params: Record<string, string | number> = {},
  ): Promise<any> {
    if (!LBankConfig.apiKey || !LBankConfig.secretKey) {
      throw new Error('LBANK_API_KEY / LBANK_SECRET_KEY not configured');
    }
    const crypto = await import('crypto');
    const timestamp = String(Date.now());
    const echostr = crypto.randomBytes(16).toString('hex');
    const signatureMethod = 'HmacSHA256';
    const toSign: Record<string, string | number> = {
      ...params,
      api_key: LBankConfig.apiKey,
      echostr,
      signature_method: signatureMethod,
      timestamp,
    };
    const paramStr = Object.keys(toSign)
      .sort()
      .map((k) => `${k}=${toSign[k]}`)
      .join('&');
    const prepared = crypto
      .createHash('md5')
      .update(paramStr, 'utf8')
      .digest('hex')
      .toUpperCase();
    const sign = crypto
      .createHmac('sha256', LBankConfig.secretKey)
      .update(prepared, 'utf8')
      .digest('hex');

    const body = new URLSearchParams({
      ...Object.fromEntries(
        Object.entries(params).map(([k, v]) => [k, String(v)]),
      ),
      api_key: LBankConfig.apiKey,
      sign,
    }).toString();

    const res = await http.post(`${LBankConfig.restBaseUrl}${path}`, body, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        timestamp,
        signature_method: signatureMethod,
        echostr,
      },
      timeout: 15_000,
    });
    return res.data;
  }

  private spotOk(body: any): boolean {
    if (!body || typeof body !== 'object') return false;
    if (body.error_code === 0 || body.error_code === '0') return true;
    if (body.result === true || body.result === 'true' || body.result === 'success') {
      return body.error_code == null || body.error_code === 0 || body.error_code === '0';
    }
    if (body.code === 0 || body.code === '0') return true;
    return false;
  }

  /** Spot USDT usable balance (0 if none). */
  async getSpotUsdt(): Promise<{ usable: number; raw: unknown }> {
    const body = await this.signedSpotPost('/v2/supplement/user_info.do');
    let usable = 0;
    if (Array.isArray(body?.data)) {
      const row = body.data.find(
        (r: any) => String(r?.coin ?? '').toLowerCase() === 'usdt',
      );
      usable = Number(row?.usableAmt ?? 0) || 0;
    }
    return { usable, raw: body };
  }

  /**
   * LBank USDT deposit address for a chain.
   * Tries common networkName variants for BEP20/ERC20.
   */
  async getDepositAddress(
    coin = 'usdt',
    network: 'bep20' | 'erc20' | 'trc20' = 'bep20',
  ): Promise<{ address: string; memo: string | null; coin: string; networkName: string }> {
    const variants =
      network === 'bep20'
        ? ['bep20', 'bep20(bsc)', 'bsc', 'BEP20']
        : network === 'erc20'
          ? ['erc20', 'eth', 'ERC20']
          : ['trc20', 'tron', 'TRC20'];

    let lastErr: unknown = null;
    for (const networkName of variants) {
      try {
        const body = await this.signedSpotPost(
          '/v2/supplement/get_deposit_address.do',
          { coin, networkName },
        );
        const addr =
          body?.data?.address ?? body?.address ?? body?.data?.depositAddress;
        if (this.spotOk(body) && addr) {
          return {
            address: String(addr),
            memo: body?.data?.memo ?? body?.memo ?? null,
            coin: String(body?.data?.coin ?? body?.coin ?? coin),
            networkName: String(
              body?.data?.networkName ?? networkName,
            ),
          };
        }
        lastErr = body;
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(
      `LBank deposit address failed for ${coin}/${network}: ${JSON.stringify(lastErr)}`,
    );
  }

  /**
   * Place a market order on LBank spot.
   * Returns null if trading is disabled (unless force) or the order fails.
   */
  async placeMarketOrder(
    symbol: string,
    side: 'buy' | 'sell',
    amount: number,
    opts?: { force?: boolean },
  ): Promise<{ orderId: string; price: string; amount: string; raw?: unknown } | null> {
    if (!LBankConfig.tradingEnabled && !opts?.force) {
      this.logger.warn(`LBank trading is DISABLED — skipping ${side} order for ${symbol}`);
      return null;
    }

    try {
      // Prefer supplement market types; fall back to generic market.
      const type = side === 'buy' ? 'buy_market' : 'sell_market';
      const body = await this.signedSpotPost('/v2/supplement/create_order.do', {
        symbol,
        type,
        // buy_market: amount = quote (USDT); sell_market: amount = base (BTC)
        amount: String(amount),
        price: side === 'buy' ? String(amount) : '0',
      });

      if (this.spotOk(body) && (body.data || body.order_id)) {
        const data = body.data ?? body;
        this.logger.log(
          `LBank order placed: ${type} ${amount} ${symbol} → ${JSON.stringify(data)}`,
        );
        return {
          orderId: String(data.order_id ?? data.orderId ?? ''),
          price: String(data.price ?? '0'),
          amount: String(data.amount ?? amount),
          raw: body,
        };
      }

      // Fallback: legacy type=market + side
      const body2 = await this.signedSpotPost('/v2/supplement/create_order.do', {
        symbol,
        side,
        type: 'market',
        amount: String(amount),
      });
      if (this.spotOk(body2) && (body2.data || body2.order_id)) {
        const data = body2.data ?? body2;
        return {
          orderId: String(data.order_id ?? data.orderId ?? ''),
          price: String(data.price ?? '0'),
          amount: String(data.amount ?? amount),
          raw: body2,
        };
      }

      this.logger.error(`LBank order failed: ${JSON.stringify({ body, body2 })}`);
      return null;
    } catch (err) {
      this.logger.error(`LBank order error: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }

  /** Diagnostic info for the WS connection and price state. */
  getWsDiagnostics() {
    const rs = this.ws?.readyState;
    const stateName = rs === WebSocket.OPEN ? 'OPEN' : rs === WebSocket.CONNECTING ? 'CONNECTING' : rs === WebSocket.CLOSING ? 'CLOSING' : rs === WebSocket.CLOSED ? 'CLOSED' : 'NO_SOCKET';
    const now = Date.now();
    const prices: Record<string, { price: number; ageSec: number }> = {};
    for (const [symbol, price] of this.lastPrice) {
      const time = this.lastPriceTime.get(symbol) ?? 0;
      prices[symbol] = { price, ageSec: Math.round((now - time) / 1000) };
    }
    return {
      wsState: stateName,
      subscribedPairs: [...this.subscribedPairs],
      subscribers: this.subscribers.size,
      prices,
    };
  }

  onModuleDestroy() {
    this.stopPing();
    if (this.healthTimer) clearInterval(this.healthTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.teardownSocket();
  }
}
