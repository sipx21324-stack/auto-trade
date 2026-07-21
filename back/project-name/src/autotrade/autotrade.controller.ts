import { Controller, Get, Param, Query, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutotradeSignal } from './autotrade-signal.entity';
import { ProfitHistory } from './profit-history.entity';
import { LBankService } from '../lbank/lbank.service';
import { AutotradeService } from './autotrade.service';

@Controller('autotrade-signals')
export class AutotradeController {
  private readonly logger = new Logger(AutotradeController.name);

  constructor(
    @InjectRepository(AutotradeSignal)
    private readonly autotradeSignalRepository: Repository<AutotradeSignal>,
    @InjectRepository(ProfitHistory)
    private readonly profitHistoryRepository: Repository<ProfitHistory>,
    private readonly lbankService: LBankService,
    private readonly autotradeService: AutotradeService,
  ) {}

  @Get()
  async findAll(
    @Query('resolution') resolution?: string,
    @Query('signalType') signalType?: string,
    @Query('status') status?: string,
  ): Promise<AutotradeSignal[]> {
    const where: Record<string, string> = {};
    if (resolution) where.resolution = resolution;
    if (signalType) where.signalType = signalType;
    if (status) where.status = status;

    return this.autotradeSignalRepository.find({
      where,
      order: { timestamp: 'DESC' },
    });
  }

  @Get('active')
  async findActive(): Promise<AutotradeSignal[]> {
    return this.autotradeSignalRepository.find({
      where: { status: 'ACTIVE' },
      order: { timestamp: 'DESC' },
    });
  }

  /** Forming HA color-change alarms (not yet confirmed signals). */
  @Get('alarms')
  async getActiveAlarms() {
    return this.autotradeService.getActiveAlarms();
  }

  @Get('active/:resolution')
  async findActiveByResolution(@Param('resolution') resolution: string): Promise<AutotradeSignal | null> {
    return this.autotradeSignalRepository.findOne({
      where: { resolution, status: 'ACTIVE' },
      order: { timestamp: 'DESC' },
    });
  }

  @Get('current-price')
  async getCurrentPrice(): Promise<{ price: number; timestamp: number }> {
    const ticker = await this.lbankService.getTicker('btc_usdt');
    return {
      price: parseFloat(ticker.price),
      timestamp: Date.now(),
    };
  }

  @Get('stats')
  async getStats() {
    const total = await this.autotradeSignalRepository.count();
    const active = await this.autotradeSignalRepository.count({ where: { status: 'ACTIVE' } });
    const exited = await this.autotradeSignalRepository.count({ where: { status: 'EXITED' } });
    const buyCount = await this.autotradeSignalRepository.count({ where: { signalType: 'BUY' } });
    const sellCount = await this.autotradeSignalRepository.count({ where: { signalType: 'SELL' } });

    const exitedSignals = await this.autotradeSignalRepository.find({
      where: { status: 'EXITED' },
    });
    const wins = exitedSignals.filter((s) => s.pnlPercentage && Number(s.pnlPercentage) > 0).length;
    const winRate = exitedSignals.length > 0 ? (wins / exitedSignals.length) * 100 : 0;

    return {
      total,
      active,
      exited,
      buyCount,
      sellCount,
      winRate: parseFloat(winRate.toFixed(1)),
    };
  }

  /**
   * Per-TF (or all) strategy analytics for history UI and backtest iteration.
   * Query: resolution?, from?, to?
   */
  @Get('analytics')
  async getAnalytics(
    @Query('resolution') resolution?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.autotradeService.getSignalAnalytics({ resolution, from, to });
  }

  @Get('profit-history/bulk')
  async getProfitHistoryBulk(
    @Query('resolution') resolution?: string,
    @Query('from') from?: string,
  ) {
    const qb = this.autotradeSignalRepository
      .createQueryBuilder('s')
      .orderBy('s.timestamp', 'DESC')
      .take(400);

    if (resolution) {
      qb.andWhere('s.resolution = :resolution', { resolution });
    }
    if (from) {
      qb.andWhere('(s.timestamp >= :from OR s.status = :activeStatus)', {
        from: new Date(from),
        activeStatus: 'ACTIVE',
      });
    }

    const signals = await qb.getMany();

    const result: Record<string, unknown>[] = [];

    for (const signal of signals) {
      let pnlValues: number[] = [];
      let profitPoints: { pnl: number; price: number; time: string }[] = [];

      if (signal.status === 'ACTIVE') {
        // Read from Redis for active signals
        const redisPoints = await this.autotradeService.getLiveProfitSequence(signal.id);
        pnlValues = redisPoints.map((p) => p.pnl);
        profitPoints = redisPoints;
      } else {
        // Read from Postgres for exited signals
        const history = await this.profitHistoryRepository.find({
          where: { signalId: signal.id },
          order: { recordedAt: 'ASC' },
        });
        pnlValues = history.map((h) => Number(h.pnlPercentage));
        profitPoints = history.map((h) => ({
          pnl: Number(h.pnlPercentage),
          price: Number(h.currentPrice),
          time: h.recordedAt instanceof Date ? h.recordedAt.toISOString() : String(h.recordedAt),
        }));
      }

      result.push({
        signalId: signal.id,
        signalType: signal.signalType,
        resolution: signal.resolution,
        status: signal.status,
        entryPrice: signal.entryPrice ? Number(signal.entryPrice) : null,
        exitPrice: signal.exitPrice ? Number(signal.exitPrice) : null,
        pnlPercentage: signal.pnlPercentage ? Number(signal.pnlPercentage) : null,
        profitSequence: profitPoints,
        sequenceLength: profitPoints.length,
        sequencePnlValues: pnlValues,
      });
    }

    const activeCount = result.filter((r) => r.status === 'ACTIVE').length;
    const withSeq = result.filter((r) => (r.sequenceLength as number) > 0).length;
    this.logger.log(`[profit-history/bulk] ${signals.length} signals (${activeCount} active) | ${withSeq} with sequence data`);

    return result;
  }

  @Get('profit-history/debug')
  async getProfitHistoryDebug() {
    const totalRecords = await this.profitHistoryRepository.count();

    const latestRecords = await this.profitHistoryRepository.find({
      order: { recordedAt: 'DESC' },
      take: 20,
    });

    const grouped = new Map<number, ProfitHistory[]>();
    for (const record of latestRecords) {
      const arr = grouped.get(record.signalId) || [];
      arr.push(record);
      grouped.set(record.signalId, arr);
    }

    const signalSequences: Record<string, unknown>[] = [];
    for (const [signalId, records] of grouped) {
      const sorted = records.sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());
      signalSequences.push({
        signalId,
        resolution: sorted[0].resolution,
        pointCount: sorted.length,
        sequence: sorted.map((r) => Number(r.pnlPercentage)),
        firstRecordedAt: sorted[0].recordedAt,
        lastRecordedAt: sorted[sorted.length - 1].recordedAt,
      });
    }

    return {
      totalRecords,
      activeSignals: signalSequences.length,
      signals: signalSequences,
      latestRawRecords: latestRecords.slice(0, 10).map((r) => ({
        id: r.id,
        signalId: r.signalId,
        pnlPercentage: Number(r.pnlPercentage),
        currentPrice: Number(r.currentPrice),
        recordedAt: r.recordedAt,
      })),
    };
  }

  @Get(':id/profit-history')
  async getProfitHistory(@Param('id') id: number) {
    const signal = await this.autotradeSignalRepository.findOne({ where: { id } });
    if (!signal) return [];

    if (signal.status === 'ACTIVE') {
      const redisData = await this.autotradeService.getLiveProfitSequence(id);
      const entry = signal.entryPrice ? Number(signal.entryPrice) : null;
      this.logger.log(`[profit-history] Signal #${id} ACTIVE ${signal.signalType} | DB entryPrice=${entry} | ${redisData.length} Redis points`);
      // Return consistent shape matching Postgres format
      return redisData.map((p) => ({
        signalId: id,
        resolution: signal.resolution,
        entryPrice: entry,
        currentPrice: p.price,
        pnlPercentage: p.pnl,
        recordedAt: p.time,
      }));
    }

    const pgData = await this.autotradeService.getProfitHistory(id);
    this.logger.log(`[profit-history] Signal #${id} ${signal.status} → ${pgData.length} Postgres points`);
    return pgData;
  }

  @Get(':id')
  async findOne(@Param('id') id: number): Promise<AutotradeSignal | null> {
    return this.autotradeSignalRepository.findOne({ where: { id } });
  }
}
