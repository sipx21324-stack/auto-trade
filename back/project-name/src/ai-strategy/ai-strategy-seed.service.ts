import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AiStrategyTemplate } from './entities/ai-strategy-template.entity';
import { AiStrategyEventSource } from './entities/ai-strategy-events.entity';
import { defaultEventSpec } from './ai-strategy.types';
import { randomBytes } from 'crypto';

@Injectable()
export class AiStrategySeedService implements OnModuleInit {
  private readonly logger = new Logger(AiStrategySeedService.name);

  constructor(
    @InjectRepository(AiStrategyTemplate)
    private readonly templates: Repository<AiStrategyTemplate>,
    @InjectRepository(AiStrategyEventSource)
    private readonly sources: Repository<AiStrategyEventSource>,
  ) {}

  async onModuleInit() {
    setTimeout(() => {
      void this.ensureSeeds().catch((e) =>
        this.logger.warn(`seed failed: ${(e as Error).message}`),
      );
    }, 4_000);
  }

  private async ensureSeeds() {
    const count = await this.templates.count();
    if (count === 0) {
      const seeds: Array<Partial<AiStrategyTemplate>> = [
        {
          name: 'BTC Event Reaction',
          kind: 'event_reaction',
          symbol: 'BTC-SWAP-USDT',
          leverage: 20,
          heat: 92,
          winRate7d: 62,
          roi7d: 18.4,
          summary:
            'News/VIP keyword → ±0.5% move in 5m opens long/short with 10% ROI TP/SL.',
          spec: defaultEventSpec('BTC-SWAP-USDT'),
          published: true,
          source: 'seed',
        },
        {
          name: 'ETH Breakout Scalp',
          kind: 'technical',
          symbol: 'ETH-SWAP-USDT',
          leverage: 25,
          heat: 78,
          winRate7d: 55,
          roi7d: 12.1,
          summary: 'Breakout + volume proxy from Market Scanner signals.',
          spec: {
            kind: 'technical',
            symbol: 'ETH-SWAP-USDT',
            leverage: 25,
            sideMode: 'long',
            open: {
              logic: 'AND',
              conditions: [
                {
                  type: 'breakout_scan',
                  params: { category: 'breakout', minAiScore: 70 },
                },
              ],
            },
            close: { tpRoiPct: 8, slRoiPct: 6 },
            labels: {
              title: 'ETH Breakout Scalp',
              longTrigger: 'Scanner breakout + AI score ≥ 70 → Long',
            },
          },
          published: true,
          source: 'seed',
        },
        {
          name: 'SOL Momentum Burst',
          kind: 'price',
          symbol: 'SOL-SWAP-USDT',
          leverage: 30,
          heat: 85,
          winRate7d: 58,
          roi7d: 22.6,
          summary: 'Price-based momentum with symmetric ROI exits.',
          spec: {
            kind: 'price',
            symbol: 'SOL-SWAP-USDT',
            leverage: 30,
            sideMode: 'both',
            open: {
              logic: 'OR',
              conditions: [
                {
                  type: 'price_move',
                  params: {
                    upPct: 1.2,
                    downPct: 1.2,
                    windowMinutes: 15,
                    standalone: true,
                  },
                },
              ],
            },
            close: { tpRoiPct: 12, slRoiPct: 8 },
            labels: {
              title: 'SOL Momentum Burst',
              longTrigger: '+1.2% in 15m → Long',
              shortTrigger: '-1.2% in 15m → Short',
            },
          },
          published: true,
          source: 'seed',
        },
        {
          name: 'Macro Oil / Risk Proxy',
          kind: 'event_reaction',
          symbol: 'BTC-SWAP-USDT',
          leverage: 15,
          heat: 88,
          winRate7d: 51,
          roi7d: 9.8,
          summary: 'Macro keywords (oil, iran, crude) → BTC risk reaction.',
          spec: {
            ...defaultEventSpec('BTC-SWAP-USDT'),
            leverage: 15,
            open: {
              logic: 'OR',
              conditions: [
                {
                  type: 'news_keyword',
                  params: {
                    keywords: ['oil', 'crude', 'iran', 'opec', 'trump'],
                    windowMinutes: 5,
                  },
                },
                {
                  type: 'price_move',
                  params: { upPct: 0.5, downPct: 0.5, windowMinutes: 5 },
                },
              ],
            },
            labels: {
              title: 'Macro Oil / Risk Proxy',
              longTrigger: 'Macro news + +0.5% / 5m → Long BTC',
              shortTrigger: 'Macro news + -0.5% / 5m → Short BTC',
            },
          },
          published: true,
          source: 'seed',
        },
      ];
      await this.templates.save(seeds.map((s) => this.templates.create(s)));
      this.logger.log(`Seeded ${seeds.length} AI strategy templates`);
    }

    const srcCount = await this.sources.count();
    if (srcCount === 0) {
      await this.sources.save(
        this.sources.create({
          handle: 'macro_vip',
          label: 'Macro VIP Feed',
          keywords: ['trump', 'tariff', 'fed', 'war', 'ceasefire'],
          webhookSecret: randomBytes(16).toString('hex'),
          active: true,
        }),
      );
      this.logger.log('Seeded default VIP event source (macro_vip)');
    }
  }
}
