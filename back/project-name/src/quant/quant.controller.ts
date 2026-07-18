import { Controller, Get, Query, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { QuantService } from './quant.service';

@ApiTags('quant')
@Controller('quant')
export class QuantController {
  private readonly logger = new Logger(QuantController.name);

  constructor(private readonly quantService: QuantService) {}

  /**
   * GET /quant/snapshot
   * Build a fresh quant snapshot (all indicators, 50 HA + 50 real candles, etc.)
   * Does NOT persist to DB — lightweight, stateless.
   */
  @Get('snapshot')
  @ApiOperation({ summary: 'Build a live quant snapshot with all indicators' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getSnapshot(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    try {
      return await this.quantService.buildSnapshot(
        symbol ?? 'btc_usdt',
        resolution ?? '5',
      );
    } catch (err) {
      this.logger.error(`Snapshot failed: ${(err as Error).message}`);
      throw new HttpException('Failed to build snapshot', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * GET /quant/analysis
   * Full analysis: snapshot + departure scores. Persisted to DB.
   */
  @Get('analysis')
  @ApiOperation({ summary: 'Run full quant analysis (snapshot + AI scores), persisted to DB' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  @ApiQuery({ name: 'persist', required: false, example: 'true' })
  async runAnalysis(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
    @Query('persist') persist?: string,
  ) {
    try {
      return await this.quantService.runAnalysis(
        symbol ?? 'btc_usdt',
        resolution ?? '5',
        persist !== 'false',
      );
    } catch (err) {
      this.logger.error(`Analysis failed: ${(err as Error).message}`);
      throw new HttpException('Failed to run analysis', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  /**
   * GET /quant/latest
   * Get the most recent persisted analysis from the DB.
   */
  @Get('latest')
  @ApiOperation({ summary: 'Get the latest persisted quant analysis' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getLatest(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const result = await this.quantService.getLatestAnalysis(
      symbol ?? 'btc_usdt',
      resolution ?? '5',
    );

    if (!result) {
      throw new HttpException('No analysis found. Run /quant/analysis first.', HttpStatus.NOT_FOUND);
    }

    return result;
  }

  /**
   * GET /quant/history
   * Get recent quant analyses (paginated).
   */
  @Get('history')
  @ApiOperation({ summary: 'Get quant analysis history' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  async getHistory(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
    @Query('limit') limit?: string,
  ) {
    return this.quantService.getAnalysisHistory(
      symbol ?? 'btc_usdt',
      resolution ?? '5',
      limit ? parseInt(limit, 10) : 20,
    );
  }

  /**
   * GET /quant/heikin-ashi
   * Get only the Heikin-Ashi signal + 50 HA candles.
   */
  @Get('heikin-ashi')
  @ApiOperation({ summary: 'Get Heikin-Ashi signal and candles' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getHeikinAshi(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const sym = symbol ?? 'btc_usdt';
    const res = resolution ?? '5';
    const candles = await this.quantService.buildSnapshot(sym, res);

    return {
      signal: candles.heikinAshi,
      haCandles: candles.haCandles,
      realCandles: candles.realCandles,
    };
  }

  /**
   * GET /quant/ichimoku
   * Get Ichimoku data for M5 and M15.
   */
  @Get('ichimoku')
  @ApiOperation({ summary: 'Get Ichimoku cloud data for M5 and M15' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  async getIchimoku(@Query('symbol') symbol?: string) {
    const sym = symbol ?? 'btc_usdt';
    const snapshot = await this.quantService.buildSnapshot(sym, '5');

    return {
      m5: snapshot.ichimokuM5,
      m15: snapshot.ichimokuM15,
    };
  }

  /**
   * GET /quant/indicators
   * Get RSI, MACD, ATR, EMA, Volume in one call.
   */
  @Get('indicators')
  @ApiOperation({ summary: 'Get RSI, MACD, ATR, EMA, Volume indicators' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getIndicators(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const sym = symbol ?? 'btc_usdt';
    const res = resolution ?? '5';
    const snapshot = await this.quantService.buildSnapshot(sym, res);

    return {
      rsi: snapshot.rsi,
      macd: snapshot.macd,
      atr: snapshot.atr,
      ema: snapshot.ema,
      volume: snapshot.volume,
    };
  }

  /**
   * GET /quant/market-structure
   * Get market structure (HH, HL, LH, LL, BOS, CHOCH, liquidity sweep).
   */
  @Get('market-structure')
  @ApiOperation({ summary: 'Get market structure analysis' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getMarketStructure(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const sym = symbol ?? 'btc_usdt';
    const res = resolution ?? '5';
    const snapshot = await this.quantService.buildSnapshot(sym, res);

    return {
      marketStructure: snapshot.marketStructure,
      supportResistance: snapshot.supportResistance,
      higherTimeframeTrend: snapshot.higherTimeframeTrend,
    };
  }

  /**
   * GET /quant/departure-scores
   * Get only the departure score breakdown.
   */
  @Get('departure-scores')
  @ApiOperation({ summary: 'Get departure score breakdown' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getDepartureScores(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const sym = symbol ?? 'btc_usdt';
    const res = resolution ?? '5';

    const snapshot = await this.quantService.buildSnapshot(sym, res);
    const aiResult = this.quantService.computeDepartureScores(snapshot);

    return {
      departureScore: aiResult.departureScore,
      trendStrength: aiResult.trendStrength,
      continuationProbability: aiResult.continuationProbability,
      fakeSignalProbability: aiResult.fakeSignalProbability,
      expectedMove: aiResult.expectedMove,
      confidence: aiResult.confidence,
      stopLossQuality: aiResult.stopLossQuality,
      takeProfitProbability: aiResult.takeProfitProbability,
      departureBreakdown: aiResult.departureBreakdown,
    };
  }

  /**
   * GET /quant/session
   * Get current trading session and BTC status.
   */
  @Get('session')
  @ApiOperation({ summary: 'Get current trading session and BTC status' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  async getSession(@Query('symbol') symbol?: string) {
    const sym = symbol ?? 'btc_usdt';
    const session = this.quantService.getTradingSession();
    const btcStatus = await this.quantService.getBtcStatus(sym);
    const orderFlow = await this.quantService.getOrderFlow(sym);

    return {
      session,
      btcStatus,
      orderFlow,
    };
  }
}