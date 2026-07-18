import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LBankService } from '../lbank/lbank.service';
import { QuantSnapshotEntity } from './quant-snapshot.entity';
import type {
  OHLCV,
  HeikinAshiCandle,
  HeikinAshiSignal,
  IchimokuData,
  RSIData,
  MACDData,
  VolumeData,
  ATRData,
  EMAData,
  MarketStructureData,
  SupportResistanceData,
  HigherTimeframeTrend,
  OrderFlowData,
  TradingSessionData,
  QuantSnapshot,
  AIAnalysisResult,
  DepartureScores,
} from './dto/quant-analysis.dto';

@Injectable()
export class QuantService {
  private readonly logger = new Logger(QuantService.name);

  constructor(
    private readonly lbankService: LBankService,
    @InjectRepository(QuantSnapshotEntity)
    private readonly snapshotRepo: Repository<QuantSnapshotEntity>,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════
  // PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Build a full quant snapshot for the given symbol + resolution.
   * This is the main entry point that gathers all 12 data categories.
   */
  async buildSnapshot(symbol = 'btc_usdt', resolution = '5'): Promise<QuantSnapshot> {
    this.logger.log(`Building quant snapshot for ${symbol} @ ${resolution}m`);

    // Fetch raw candles for primary timeframe (50 candles)
    const rawCandles = await this.lbankService.getKlines(symbol, resolution, 50);

    // Fetch candles for higher timeframes
    const [m15Candles, h1Candles, h4Candles] = await Promise.all([
      this.lbankService.getKlines(symbol, '15', 50),
      this.lbankService.getKlines(symbol, '60', 50),
      this.lbankService.getKlines(symbol, '240', 50),
    ]);

    // Calculate all indicators in parallel where possible
    const haCandles = this.calculateHeikinAshi(rawCandles);
    const heikinAshiSignal = this.analyzeHeikinAshi(haCandles);
    const ichimokuM5 = this.calculateIchimoku(rawCandles);
    const ichimokuM15 = this.calculateIchimoku(m15Candles);
    const rsi = this.calculateRSI(rawCandles);
    const macd = this.calculateMACD(rawCandles);
    const atr = this.calculateATR(rawCandles);
    const volume = this.calculateVolume(rawCandles);
    const ema = this.calculateEMA(rawCandles);
    const marketStructure = this.analyzeMarketStructure(rawCandles);
    const supportResistance = this.findSupportResistance(rawCandles);
    const higherTimeframeTrend = this.analyzeHigherTimeframes(m15Candles, h1Candles, h4Candles);
    const tradingSession = this.getTradingSession();
    const btcStatus = await this.getBtcStatus(symbol);
    const orderFlow = await this.getOrderFlow(symbol);

    const snapshot: QuantSnapshot = {
      timestamp: new Date().toISOString(),
      symbol,
      heikinAshi: heikinAshiSignal,
      haCandles: haCandles.slice(-50),
      realCandles: rawCandles.slice(-50).map(({ time, open, high, low, close, volume: v }) => ({
        time, open, high, low, close, volume: v,
      })),
      ichimokuM5,
      ichimokuM15,
      rsi,
      macd,
      atr,
      volume,
      ema,
      marketStructure,
      supportResistance,
      higherTimeframeTrend,
      orderFlow,
      tradingSession,
      btcStatus,
    };

    return snapshot;
  }

  /**
   * Run full analysis: build snapshot + compute departure scores.
   * Optionally persists the result to the database.
   */
  async runAnalysis(
    symbol = 'btc_usdt',
    resolution = '5',
    persist = true,
  ): Promise<{ snapshot: QuantSnapshot; aiResult: AIAnalysisResult }> {
    const snapshot = await this.buildSnapshot(symbol, resolution);
    const aiResult = this.computeDepartureScores(snapshot);

    if (persist) {
      const entity = this.snapshotRepo.create({
        symbol,
        resolution,
        timestamp: new Date(),
        snapshot,
        aiResult,
        departureScore: aiResult.departureScore,
        trendStrength: aiResult.trendStrength,
        confidence: aiResult.confidence,
      });
      await this.snapshotRepo.save(entity);
      this.logger.log(`Persisted quant snapshot for ${symbol} @ ${resolution}m`);
    }

    return { snapshot, aiResult };
  }

  /**
   * Get the latest quant analysis from the database.
   */
  async getLatestAnalysis(symbol = 'btc_usdt', resolution = '5'): Promise<QuantSnapshotEntity | null> {
    return this.snapshotRepo.findOne({
      where: { symbol, resolution },
      order: { timestamp: 'DESC' },
    });
  }

  /**
   * Get recent quant analyses (paginated).
   */
  async getAnalysisHistory(
    symbol = 'btc_usdt',
    resolution = '5',
    limit = 20,
  ): Promise<QuantSnapshotEntity[]> {
    return this.snapshotRepo.find({
      where: { symbol, resolution },
      order: { timestamp: 'DESC' },
      take: limit,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  // CRON: Auto-analyze every 5 minutes
  // ═══════════════════════════════════════════════════════════════════════

  @Cron('0 */5 * * * *')
  async autoAnalyze() {
    try {
      this.logger.log('Cron: running quant analysis…');
      await this.runAnalysis('btc_usdt', '5', true);
      this.logger.log('Cron: quant analysis complete');
    } catch (err) {
      this.logger.error(`Cron: quant analysis failed: ${(err as Error).message}`);
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 1. HEIKIN-ASHI CALCULATION & SIGNAL
  // ═══════════════════════════════════════════════════════════════════════

  calculateHeikinAshi(candles: OHLCV[]): HeikinAshiCandle[] {
    const result: HeikinAshiCandle[] = [];

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      const haClose = (c.open + c.high + c.low + c.close) / 4;

      let haOpen: number;
      if (i === 0) {
        haOpen = (c.open + c.close) / 2;
      } else {
        haOpen = (result[i - 1].open + result[i - 1].close) / 2;
      }

      const haHigh = Math.max(c.high, haOpen, haClose);
      const haLow = Math.min(c.low, haOpen, haClose);

      result.push({
        time: c.time,
        open: haOpen,
        high: haHigh,
        low: haLow,
        close: haClose,
        volume: c.volume,
      });
    }

    return result;
  }

  analyzeHeikinAshi(haCandles: HeikinAshiCandle[]): HeikinAshiSignal {
    const curr = haCandles[haCandles.length - 1];
    const prev = haCandles[haCandles.length - 2];

    const currIsGreen = curr.close >= curr.open;
    const prevIsGreen = prev.close >= prev.open;

    const bodySize = Math.abs(curr.close - curr.open);
    const upperShadow = curr.high - Math.max(curr.open, curr.close);
    const lowerShadow = Math.min(curr.open, curr.close) - curr.low;
    const isShadowless = upperShadow < bodySize * 0.05 && lowerShadow < bodySize * 0.05;

    // Reversal strength: 0-100 based on color change + body size + shadow absence
    let reversalStrength = 0;
    if (currIsGreen !== prevIsGreen) {
      reversalStrength += 40; // color change = base 40
    }
    // Body size relative to candle range
    const range = curr.high - curr.low;
    if (range > 0) {
      reversalStrength += Math.min(30, (bodySize / range) * 30);
    }
    // Shadowlessness bonus
    if (isShadowless) {
      reversalStrength += 30;
    } else {
      // Less shadow = stronger
      if (range > 0) {
        const shadowRatio = (upperShadow + lowerShadow) / range;
        reversalStrength += Math.max(0, 30 - shadowRatio * 30);
      }
    }

    return {
      previousColor: prevIsGreen ? 'green' : 'red',
      currentColor: currIsGreen ? 'green' : 'red',
      bodySize: round(bodySize),
      upperShadow: round(upperShadow),
      lowerShadow: round(lowerShadow),
      isShadowless,
      reversalStrength: round(Math.min(100, reversalStrength)),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 2. ICHIMOKU CLOUD
  // ═══════════════════════════════════════════════════════════════════════

  calculateIchimoku(candles: OHLCV[]): IchimokuData {
    // Standard Ichimoku settings: 9, 26, 52
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const closes = candles.map((c) => c.close);
    const currentPrice = closes[closes.length - 1];

    const tenkan = this.ichimokuMidline(highs, lows, 9);
    const kijun = this.ichimokuMidline(highs, lows, 26);
    const senkouA = round((tenkan + kijun) / 2);

    // Senkou B: 52-period midline
    const senkouB = this.ichimokuMidline(highs, lows, 52);

    const cloudColor = senkouA >= senkouB ? 'green' : 'red' as const;
    const cloudTop = Math.max(senkouA, senkouB);
    const cloudBottom = Math.min(senkouA, senkouB);
    const distanceToCloud = round(currentPrice - (cloudTop + cloudBottom) / 2);
    const priceAboveCloud = currentPrice > cloudTop;

    return {
      tenkan: round(tenkan),
      kijun: round(kijun),
      senkouA,
      senkouB: round(senkouB),
      cloudColor,
      distanceToCloud,
      priceAboveCloud,
    };
  }

  private ichimokuMidline(highs: number[], lows: number[], period: number): number {
    if (highs.length < period) {
      // Fallback to what we have
      const h = Math.max(...highs);
      const l = Math.min(...lows);
      return (h + l) / 2;
    }
    const slice = highs.length;
    const h = Math.max(...highs.slice(slice - period));
    const l = Math.min(...lows.slice(slice - period));
    return (h + l) / 2;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 3. RSI (Relative Strength Index)
  // ═══════════════════════════════════════════════════════════════════════

  calculateRSI(candles: OHLCV[], period = 14): RSIData {
    const closes = candles.map((c) => c.close);
    const rsiValues = this.rsiSeries(closes, period);

    const current = rsiValues[rsiValues.length - 1] ?? 50;
    const previous = rsiValues[rsiValues.length - 2] ?? 50;
    const slope = round(current - previous);

    // Divergence detection (simplified: compare price direction vs RSI direction over last 10 candles)
    const divergence = this.detectRSIDivergence(closes, rsiValues);

    return {
      current: round(current),
      previous: round(previous),
      slope,
      divergence,
    };
  }

  private rsiSeries(closes: number[], period: number): number[] {
    if (closes.length < period + 1) return [50];

    const gains: number[] = [];
    const losses: number[] = [];

    for (let i = 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      gains.push(diff > 0 ? diff : 0);
      losses.push(diff < 0 ? -diff : 0);
    }

    let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

    const rsiValues: number[] = [];

    for (let i = period; i < gains.length; i++) {
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      rsiValues.push(100 - 100 / (1 + rs));

      // Smoothed moving average
      avgGain = (avgGain * (period - 1) + gains[i]) / period;
      avgLoss = (avgLoss * (period - 1) + losses[i]) / period;
    }

    return rsiValues.length > 0 ? rsiValues : [50];
  }

  private detectRSIDivergence(closes: number[], rsiValues: number[]): 'bullish' | 'bearish' | 'none' {
    if (closes.length < 20 || rsiValues.length < 10) return 'none';

    const n = Math.min(10, rsiValues.length);
    const recentCloses = closes.slice(-n);
    const recentRSI = rsiValues.slice(-n);

    // Price making lower lows but RSI making higher lows → bullish divergence
    const priceSlope = recentCloses[n - 1] - recentCloses[0];
    const rsiSlope = recentRSI[n - 1] - recentRSI[0];

    if (priceSlope < 0 && rsiSlope > 0) return 'bullish';
    if (priceSlope > 0 && rsiSlope < 0) return 'bearish';
    return 'none';
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 4. MACD (Moving Average Convergence Divergence)
  // ═══════════════════════════════════════════════════════════════════════

  calculateMACD(candles: OHLCV[], fast = 12, slow = 26, signalPeriod = 9): MACDData {
    const closes = candles.map((c) => c.close);
    const emaFast = this.emaSeries(closes, fast);
    const emaSlow = this.emaSeries(closes, slow);

    // MACD line = EMA(fast) - EMA(slow)
    const macdLine: number[] = [];
    const len = Math.min(emaFast.length, emaSlow.length);
    for (let i = 0; i < len; i++) {
      macdLine.push(emaFast[emaFast.length - len + i] - emaSlow[emaSlow.length - len + i]);
    }

    // Signal line = EMA(MACD, signalPeriod)
    const signalLine = this.emaSeries(macdLine, signalPeriod);

    // Histogram = MACD - Signal
    const currentMACD = macdLine[macdLine.length - 1] ?? 0;
    const currentSignal = signalLine[signalLine.length - 1] ?? 0;
    const histogram = currentMACD - currentSignal;

    // Previous histogram for slope
    const prevMACD = macdLine[macdLine.length - 2] ?? 0;
    const prevSignal = signalLine[signalLine.length - 2] ?? 0;
    const prevHistogram = prevMACD - prevSignal;

    // Cross detection
    let cross: 'bullish' | 'bearish' | 'none' = 'none';
    if (macdLine.length >= 2 && signalLine.length >= 2) {
      const currAbove = currentMACD > currentSignal;
      const prevAbove = prevMACD > prevSignal;
      if (currAbove && !prevAbove) cross = 'bullish';
      if (!currAbove && prevAbove) cross = 'bearish';
    }

    return {
      macd: round(currentMACD),
      signal: round(currentSignal),
      histogram: round(histogram),
      histogramSlope: round(histogram - prevHistogram),
      cross,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 5. ATR (Average True Range)
  // ═══════════════════════════════════════════════════════════════════════

  calculateATR(candles: OHLCV[]): ATRData {
    return {
      atr14: round(this.atr(candles, 14)),
      atr50: round(this.atr(candles, 50)),
    };
  }

  private atr(candles: OHLCV[], period: number): number {
    if (candles.length < 2) return 0;

    const trueRanges: number[] = [];
    for (let i = 1; i < candles.length; i++) {
      const c = candles[i];
      const prev = candles[i - 1];
      const tr = Math.max(
        c.high - c.low,
        Math.abs(c.high - prev.close),
        Math.abs(c.low - prev.close),
      );
      trueRanges.push(tr);
    }

    if (trueRanges.length === 0) return 0;

    // Use at most `period` true ranges
    const slice = trueRanges.slice(-period);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 6. VOLUME ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════

  calculateVolume(candles: OHLCV[]): VolumeData {
    const volumes = candles.map((c) => c.volume);
    const current = volumes[volumes.length - 1] ?? 0;

    const last20 = volumes.slice(-20);
    const average20 = last20.length > 0
      ? last20.reduce((a, b) => a + b, 0) / last20.length
      : 0;

    // Volume spike: current > 2x average
    const spike = average20 > 0 ? current > average20 * 2 : false;

    // Delta: approximated as volume * (close - open) / (high - low)
    // Positive delta = buying pressure, negative = selling pressure
    const last = candles[candles.length - 1];
    const range = last ? last.high - last.low : 0;
    const delta = last && range > 0
      ? round(last.volume * (last.close - last.open) / range)
      : 0;

    return {
      current: round(current),
      average20: round(average20),
      spike,
      delta,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 7. EMA (Exponential Moving Averages)
  // ═══════════════════════════════════════════════════════════════════════

  calculateEMA(candles: OHLCV[]): EMAData {
    const closes = candles.map((c) => c.close);

    const ema20Values = this.emaSeries(closes, 20);
    const ema50Values = this.emaSeries(closes, 50);
    // EMA 200 needs more data; use what we have
    const ema200Values = this.emaSeries(closes, Math.min(200, closes.length));

    return {
      ema20: round(ema20Values[ema20Values.length - 1] ?? closes[closes.length - 1]),
      ema50: round(ema50Values[ema50Values.length - 1] ?? closes[closes.length - 1]),
      ema200: round(ema200Values[ema200Values.length - 1] ?? closes[closes.length - 1]),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 8. MARKET STRUCTURE (HH, HL, LH, LL, BOS, CHOCH)
  // ═══════════════════════════════════════════════════════════════════════

  analyzeMarketStructure(candles: OHLCV[]): MarketStructureData {
    // Find swing highs and swing lows
    const swings = this.findSwingPoints(candles);
    if (swings.length < 4) {
      return {
        higherHigh: false,
        higherLow: false,
        lowerHigh: false,
        lowerLow: false,
        breakOfStructure: 'none',
        choch: 'none',
        liquiditySweep: false,
      };
    }

    // Get the last few swing points
    const recentSwings = swings.slice(-6);
    const swingHighs = recentSwings.filter((s) => s.type === 'high');
    const swingLows = recentSwings.filter((s) => s.type === 'low');

    // Compare last two swing highs
    let higherHigh = false;
    let lowerHigh = false;
    if (swingHighs.length >= 2) {
      const last = swingHighs[swingHighs.length - 1];
      const prev = swingHighs[swingHighs.length - 2];
      higherHigh = last.price > prev.price;
      lowerHigh = last.price < prev.price;
    }

    // Compare last two swing lows
    let higherLow = false;
    let lowerLow = false;
    if (swingLows.length >= 2) {
      const last = swingLows[swingLows.length - 1];
      const prev = swingLows[swingLows.length - 2];
      higherLow = last.price > prev.price;
      lowerLow = last.price < prev.price;
    }

    // BOS (Break of Structure): price broke above previous swing high or below previous swing low
    const currentPrice = candles[candles.length - 1].close;
    let breakOfStructure: 'bullish' | 'bearish' | 'none' = 'none';

    if (swingHighs.length >= 1) {
      const lastHigh = swingHighs[swingHighs.length - 1];
      if (currentPrice > lastHigh.price) breakOfStructure = 'bullish';
    }
    if (swingLows.length >= 1) {
      const lastLow = swingLows[swingLows.length - 1];
      if (currentPrice < lastLow.price) breakOfStructure = 'bearish';
    }

    // CHOCH (Change of Character): trend direction changed
    // If we were making HH/HL and now start making LH/LL → bearish CHOCH
    let choch: 'bullish' | 'bearish' | 'none' = 'none';
    if (swingHighs.length >= 2 && swingLows.length >= 2) {
      const prevHigherHigh = swingHighs[swingHighs.length - 2].price < swingHighs[swingHighs.length - 1].price;
      const prevHigherLow = swingLows.length >= 2 && swingLows[swingLows.length - 2].price < swingLows[swingLows.length - 1].price;

      if (prevHigherHigh && lowerHigh && lowerLow) choch = 'bearish';
      if (!prevHigherHigh && higherHigh && higherLow) choch = 'bullish';
    }

    // Liquidity sweep: wick beyond swing high/low but close back inside
    let liquiditySweep = false;
    const lastCandle = candles[candles.length - 1];
    if (swingHighs.length >= 1) {
      const lastHigh = swingHighs[swingHighs.length - 1];
      if (lastCandle.high > lastHigh.price && lastCandle.close < lastHigh.price) {
        liquiditySweep = true;
      }
    }
    if (swingLows.length >= 1) {
      const lastLow = swingLows[swingLows.length - 1];
      if (lastCandle.low < lastLow.price && lastCandle.close > lastLow.price) {
        liquiditySweep = true;
      }
    }

    return {
      higherHigh,
      higherLow,
      lowerHigh,
      lowerLow,
      breakOfStructure,
      choch,
      liquiditySweep,
    };
  }

  private findSwingPoints(candles: OHLCV[]): Array<{ type: 'high' | 'low'; price: number; index: number }> {
    const swings: Array<{ type: 'high' | 'low'; price: number; index: number }> = [];
    const lookback = 3; // candles on each side

    for (let i = lookback; i < candles.length - lookback; i++) {
      const isSwingHigh = this.isSwingHigh(candles, i, lookback);
      const isSwingLow = this.isSwingLow(candles, i, lookback);

      if (isSwingHigh) {
        swings.push({ type: 'high', price: candles[i].high, index: i });
      }
      if (isSwingLow) {
        swings.push({ type: 'low', price: candles[i].low, index: i });
      }
    }

    return swings;
  }

  private isSwingHigh(candles: OHLCV[], index: number, lookback: number): boolean {
    const high = candles[index].high;
    for (let j = 1; j <= lookback; j++) {
      if (candles[index - j].high >= high || candles[index + j].high >= high) return false;
    }
    return true;
  }

  private isSwingLow(candles: OHLCV[], index: number, lookback: number): boolean {
    const low = candles[index].low;
    for (let j = 1; j <= lookback; j++) {
      if (candles[index - j].low <= low || candles[index + j].low <= low) return false;
    }
    return true;
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 9. SUPPORT & RESISTANCE
  // ═══════════════════════════════════════════════════════════════════════

  findSupportResistance(candles: OHLCV[]): SupportResistanceData {
    const currentPrice = candles[candles.length - 1].close;

    // Find significant price levels using swing points
    const levels = this.findSwingPoints(candles);

    const resistances = levels
      .filter((l) => l.type === 'high' && l.price > currentPrice)
      .sort((a, b) => a.price - b.price);

    const supports = levels
      .filter((l) => l.type === 'low' && l.price < currentPrice)
      .sort((a, b) => b.price - a.price);

    const nearestResistance = resistances.length > 0 ? resistances[0].price : currentPrice * 1.02;
    const nearestSupport = supports.length > 0 ? supports[0].price : currentPrice * 0.98;

    return {
      nearestResistance: round(nearestResistance),
      resistanceDistance: round(((nearestResistance - currentPrice) / currentPrice) * 100),
      nearestSupport: round(nearestSupport),
      supportDistance: round(((currentPrice - nearestSupport) / currentPrice) * 100),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 10. HIGHER TIMEFRAME TREND ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════

  analyzeHigherTimeframes(
    m15Candles: OHLCV[],
    h1Candles: OHLCV[],
    h4Candles: OHLCV[],
  ): HigherTimeframeTrend {
    return {
      m15: this.determineTrend(m15Candles),
      h1: this.determineTrend(h1Candles),
      h4: this.determineTrend(h4Candles),
    };
  }

  private determineTrend(candles: OHLCV[]): 'bullish' | 'bearish' | 'neutral' {
    if (candles.length < 10) return 'neutral';

    const closes = candles.map((c) => c.close);
    const ema20 = this.emaSeries(closes, 20);
    const ema50 = this.emaSeries(closes, Math.min(50, closes.length));

    const currentEMA20 = ema20[ema20.length - 1];
    const currentEMA50 = ema50[ema50.length - 1];
    const currentPrice = closes[closes.length - 1];

    // Simple trend determination
    if (currentPrice > currentEMA20 && currentEMA20 > currentEMA50) return 'bullish';
    if (currentPrice < currentEMA20 && currentEMA20 < currentEMA50) return 'bearish';
    return 'neutral';
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 11. ORDER FLOW (external data)
  // ═══════════════════════════════════════════════════════════════════════

  async getOrderFlow(symbol: string): Promise<OrderFlowData> {
    // These would ideally come from Binance/Bybit APIs
    // For now, return nulls — to be integrated with exchange APIs
    this.logger.debug(`Order flow data requested for ${symbol} (placeholder)`);
    return {
      openInterest: null,
      fundingRate: null,
      longShortRatio: null,
      liquidation: {
        longLiquidation: null,
        shortLiquidation: null,
      },
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // 12. TRADING SESSION & BTC STATUS
  // ═══════════════════════════════════════════════════════════════════════

  getTradingSession(): TradingSessionData {
    const now = new Date();
    const utcHour = now.getUTCHours();
    const utcMinute = now.getUTCMinutes();

    let session: TradingSessionData['currentSession'] = 'off_hours';

    // Asia: 00:00-08:00 UTC
    if (utcHour >= 0 && utcHour < 8) session = 'asia';
    // London: 08:00-16:00 UTC
    else if (utcHour >= 8 && utcHour < 16) session = 'london';
    // New York: 13:00-22:00 UTC (overlap with London from 13-16)
    else if (utcHour >= 13 && utcHour < 22) session = 'new_york';

    return {
      currentSession: session,
      hour: utcHour,
      minute: utcMinute,
    };
  }

  async getBtcStatus(symbol: string): Promise<QuantSnapshot['btcStatus']> {
    try {
      const ticker = await this.lbankService.getTicker('btc_usdt');
      const price = parseFloat(ticker.price);
      const change24h = parseFloat(ticker.change ?? '0');

      return {
        price,
        trend24h: change24h >= 0 ? 'bullish' : 'bearish',
        change24h,
      };
    } catch {
      return { price: 0, trend24h: 'neutral', change24h: 0 };
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  // DEPARTURE SCORES (sub-scores combined into AI analysis)
  // ═══════════════════════════════════════════════════════════════════════

  computeDepartureScores(snapshot: QuantSnapshot): AIAnalysisResult {
    const departureBreakdown: DepartureScores = {
      momentum: this.scoreMomentum(snapshot),
      impulse: this.scoreImpulse(snapshot),
      trendAlignment: this.scoreTrendAlignment(snapshot),
      liquidity: this.scoreLiquidity(snapshot),
      volatility: this.scoreVolatility(snapshot),
      continuation: this.scoreContinuation(snapshot),
      reversal: this.scoreReversal(snapshot),
      risk: this.scoreRisk(snapshot),
    };

    // Weighted average for overall departure score
    const weights = {
      momentum: 0.15,
      impulse: 0.10,
      trendAlignment: 0.20,
      liquidity: 0.10,
      volatility: 0.10,
      continuation: 0.15,
      reversal: 0.10,
      risk: 0.10,
    };

    const departureScore = round(
      Object.entries(departureBreakdown).reduce(
        (sum, [key, val]) => sum + val * weights[key as keyof DepartureScores],
        0,
      ),
    );

    // Trend strength: combination of trend alignment, higher TF agreement, and market structure
    const trendStrength = round(
      (departureBreakdown.trendAlignment * 0.4 +
        departureBreakdown.momentum * 0.3 +
        departureBreakdown.continuation * 0.3),
    );

    // Continuation probability
    const continuationProbability = round(
      (departureBreakdown.continuation * 0.5 +
        departureBreakdown.trendAlignment * 0.3 +
        (100 - departureBreakdown.reversal) * 0.2),
    );

    // Fake signal probability
    const fakeSignalProbability = round(
      (departureBreakdown.reversal * 0.4 +
        departureBreakdown.risk * 0.3 +
        (100 - departureBreakdown.momentum) * 0.3),
    );

    // Confidence: high when trend alignment + momentum are strong and risk is low
    const confidence = round(
      (departureBreakdown.trendAlignment * 0.3 +
        departureBreakdown.momentum * 0.2 +
        departureBreakdown.continuation * 0.2 +
        (100 - departureBreakdown.risk) * 0.15 +
        (100 - departureBreakdown.reversal) * 0.15),
    );

    // Stop loss quality based on ATR and support/resistance
    const stopLossQuality = this.scoreStopLossQuality(snapshot);

    // Expected move in ATR units
    const atrValue = snapshot.atr.atr14 || 1;
    const expectedMoveMultiplier = round(
      (departureBreakdown.momentum / 100) * 3 + 0.5,
      1,
    );

    // Take profit probabilities
    const takeProfitProbability = {
      TP1: round(Math.max(20, Math.min(99, confidence * 1.05))),
      TP2: round(Math.max(10, Math.min(90, confidence * 0.85))),
      TP3: round(Math.max(5, Math.min(80, confidence * 0.6))),
    };

    return {
      departureScore,
      trendStrength,
      continuationProbability,
      fakeSignalProbability,
      expectedMove: `${expectedMoveMultiplier} ATR`,
      confidence,
      stopLossQuality,
      takeProfitProbability,
      departureBreakdown,
    };
  }

  private scoreMomentum(s: QuantSnapshot): number {
    let score = 50;

    // RSI momentum
    if (s.rsi.current > 60) score += 15;
    else if (s.rsi.current < 40) score -= 15;

    // RSI slope
    if (Math.abs(s.rsi.slope) > 3) score += s.rsi.slope > 0 ? 10 : -10;

    // MACD histogram
    if (s.macd.histogram > 0) score += 10;
    else score -= 10;

    // MACD cross
    if (s.macd.cross === 'bullish') score += 15;
    else if (s.macd.cross === 'bearish') score -= 15;

    return clamp(score);
  }

  private scoreImpulse(s: QuantSnapshot): number {
    let score = 50;

    // Heikin-Ashi body size relative to range
    if (s.heikinAshi.isShadowless) score += 25;
    else if (s.heikinAshi.bodySize > s.heikinAshi.upperShadow + s.heikinAshi.lowerShadow) score += 15;

    // Reversal strength
    score += (s.heikinAshi.reversalStrength - 50) * 0.5;

    // Volume spike
    if (s.volume.spike) score += 15;

    // Volume delta direction
    if (s.heikinAshi.currentColor === 'green' && s.volume.delta > 0) score += 10;
    if (s.heikinAshi.currentColor === 'red' && s.volume.delta < 0) score += 10;

    return clamp(score);
  }

  private scoreTrendAlignment(s: QuantSnapshot): number {
    let score = 50;
    const currentDir = s.heikinAshi.currentColor === 'green' ? 'bullish' : 'bearish';

    // Higher timeframe alignment
    if (s.higherTimeframeTrend.m15 === currentDir) score += 12;
    if (s.higherTimeframeTrend.h1 === currentDir) score += 12;
    if (s.higherTimeframeTrend.h4 === currentDir) score += 16;

    // EMA alignment
    if (s.ema.ema20 > s.ema.ema50 && currentDir === 'bullish') score += 10;
    if (s.ema.ema20 < s.ema.ema50 && currentDir === 'bearish') score += 10;

    // Price above/below cloud
    if (s.ichimokuM5.priceAboveCloud && currentDir === 'bullish') score += 10;
    if (!s.ichimokuM5.priceAboveCloud && currentDir === 'bearish') score += 10;

    return clamp(score);
  }

  private scoreLiquidity(s: QuantSnapshot): number {
    let score = 50;

    // Volume relative to average
    const volRatio = s.volume.average20 > 0 ? s.volume.current / s.volume.average20 : 1;
    score += Math.min(20, (volRatio - 1) * 20);

    // Liquidity sweep detection
    if (s.marketStructure.liquiditySweep) score += 20;

    // Distance to support/resistance (closer = more liquidity)
    const distToRes = s.supportResistance.resistanceDistance;
    const distToSup = s.supportResistance.supportDistance;
    if (distToRes < 0.5 || distToSup < 0.5) score += 10;

    return clamp(score);
  }

  private scoreVolatility(s: QuantSnapshot): number {
    let score = 50;

    // ATR14 vs ATR50: expanding volatility
    if (s.atr.atr50 > 0) {
      const atrRatio = s.atr.atr14 / s.atr.atr50;
      if (atrRatio > 1.2) score += 20; // expanding
      else if (atrRatio < 0.8) score -= 15; // contracting
    }

    // Volume spike increases volatility
    if (s.volume.spike) score += 15;

    return clamp(score);
  }

  private scoreContinuation(s: QuantSnapshot): number {
    let score = 50;

    // Market structure continuation
    if (s.marketStructure.higherHigh && s.marketStructure.higherLow) score += 25;
    if (s.marketStructure.lowerHigh && s.marketStructure.lowerLow) score -= 25;

    // BOS in direction
    if (s.marketStructure.breakOfStructure === 'bullish' && s.heikinAshi.currentColor === 'green') score += 20;
    if (s.marketStructure.breakOfStructure === 'bearish' && s.heikinAshi.currentColor === 'red') score += 20;

    // Trend alignment bonus
    if (s.higherTimeframeTrend.h1 === 'bullish' && s.heikinAshi.currentColor === 'green') score += 10;
    if (s.higherTimeframeTrend.h1 === 'bearish' && s.heikinAshi.currentColor === 'red') score += 10;

    return clamp(score);
  }

  private scoreReversal(s: QuantSnapshot): number {
    let score = 30; // Start low (low reversal probability is good)

    // CHOCH detection
    if (s.marketStructure.choch !== 'none') score += 30;

    // RSI divergence
    if (s.rsi.divergence !== 'none') score += 20;

    // MACD cross against trend
    const currentDir = s.heikinAshi.currentColor === 'green' ? 'bullish' : 'bearish';
    if (s.macd.cross !== 'none' && s.macd.cross !== currentDir) score += 15;

    return clamp(score);
  }

  private scoreRisk(s: QuantSnapshot): number {
    let score = 30; // Start with moderate risk

    // High volatility = high risk
    if (s.atr.atr50 > 0 && s.atr.atr14 / s.atr.atr50 > 1.5) score += 25;

    // Low volume = high risk (illiquid)
    if (s.volume.average20 > 0 && s.volume.current < s.volume.average20 * 0.5) score += 20;

    // Against higher timeframe trend
    const currentDir = s.heikinAshi.currentColor === 'green' ? 'bullish' : 'bearish';
    if (s.higherTimeframeTrend.h4 !== 'neutral' && s.higherTimeframeTrend.h4 !== currentDir) score += 15;

    // Close to major S/R level (potential rejection)
    if (s.supportResistance.resistanceDistance < 0.3 && currentDir === 'bullish') score += 10;
    if (s.supportResistance.supportDistance < 0.3 && currentDir === 'bearish') score += 10;

    return clamp(score);
  }

  private scoreStopLossQuality(s: QuantSnapshot): number {
    let score = 50;

    // SL should be beyond a swing point
    // Tight SL relative to ATR = good quality
    const atrValue = s.atr.atr14;
    if (atrValue > 0) {
      // ATR-based SL sizing is reasonable
      score += 20;
    }

    // Support/resistance proximity helps define SL
    if (s.supportResistance.nearestSupport > 0) score += 15;
    if (s.supportResistance.nearestResistance > 0) score += 15;

    return clamp(score);
  }

  // ═══════════════════════════════════════════════════════════════════════
  // UTILITY: EMA calculation
  // ═══════════════════════════════════════════════════════════════════════

  private emaSeries(data: number[], period: number): number[] {
    if (data.length === 0) return [];
    if (data.length < period) return [data[data.length - 1]];

    const multiplier = 2 / (period + 1);
    const result: number[] = [];

    // SMA for the first `period` values
    const sma = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
    result.push(sma);

    // EMA for the rest
    for (let i = period; i < data.length; i++) {
      const ema = (data[i] - result[result.length - 1]) * multiplier + result[result.length - 1];
      result.push(ema);
    }

    return result;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════

function round(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, round(value)));
}