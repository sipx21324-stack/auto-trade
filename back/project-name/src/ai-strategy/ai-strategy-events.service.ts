import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { randomBytes } from 'crypto';
import { NewsService } from '../news/news.service';
import { ToobitService } from '../toobit/toobit.service';
import {
  AiStrategyEvent,
  AiStrategyEventSource,
} from './entities/ai-strategy-events.entity';

@Injectable()
export class AiStrategyEventsService {
  private readonly logger = new Logger(AiStrategyEventsService.name);
  private lastNewsSync = 0;

  constructor(
    @InjectRepository(AiStrategyEvent)
    private readonly events: Repository<AiStrategyEvent>,
    @InjectRepository(AiStrategyEventSource)
    private readonly sources: Repository<AiStrategyEventSource>,
    private readonly news: NewsService,
    private readonly toobit: ToobitService,
  ) {}

  async listSources() {
    const rows = await this.sources.find({ order: { id: 'ASC' } });
    return rows.map((s) => ({
      id: s.id,
      handle: s.handle,
      label: s.label,
      keywords: s.keywords,
      active: s.active,
      // secret only for admin responses — masked here
      webhookHint: `POST /ai-strategy/events/webhook/${s.id}`,
    }));
  }

  async adminListSources() {
    return this.sources.find({ order: { id: 'ASC' } });
  }

  async upsertSource(body: {
    id?: number;
    handle: string;
    label: string;
    keywords?: string[];
    webhookSecret?: string;
    active?: boolean;
  }) {
    let row: AiStrategyEventSource | null = null;
    if (body.id) {
      row = await this.sources.findOne({ where: { id: body.id } });
    }
    if (!row) {
      row = this.sources.create({
        handle: body.handle,
        label: body.label,
        keywords: body.keywords ?? [],
        webhookSecret: body.webhookSecret || randomSecret(),
        active: body.active !== false,
      });
    } else {
      row.handle = body.handle;
      row.label = body.label;
      if (body.keywords) row.keywords = body.keywords;
      if (body.webhookSecret) row.webhookSecret = body.webhookSecret;
      if (body.active != null) row.active = body.active;
    }
    return this.sources.save(row);
  }

  async ingestWebhook(
    sourceId: number,
    secret: string,
    body: { text?: string; symbol?: string; at?: string },
  ) {
    const src = await this.sources.findOne({ where: { id: sourceId } });
    if (!src || !src.active) throw new NotFoundException('Source not found');
    if (src.webhookSecret !== secret) {
      throw new ForbiddenException('Invalid webhook secret');
    }
    const text = String(body.text ?? '').trim();
    if (!text) throw new BadRequestException('text required');

    const matched = matchKeywords(text, src.keywords);
    const symbol = (body.symbol || 'BTC-SWAP-USDT').toUpperCase();
    let refPrice: number | null = null;
    try {
      refPrice = await this.toobit.getMarkPrice(symbol);
    } catch {
      /* ignore */
    }

    const event = await this.events.save(
      this.events.create({
        source: src.handle,
        sourceId: src.id,
        text,
        kind: 'vip',
        matchedKeywords: matched,
        refPrice,
        symbol,
        eventAt: body.at ? new Date(body.at) : new Date(),
      }),
    );
    return event;
  }

  /** Pull recent news headlines into event stream for keyword strategies. */
  async syncNewsKeywords(force = false) {
    const now = Date.now();
    if (!force && now - this.lastNewsSync < 60_000) return { skipped: true };
    this.lastNewsSync = now;

    const sources = await this.sources.find({ where: { active: true } });
    const globalKeywords = new Set<string>();
    for (const s of sources) {
      for (const k of s.keywords ?? []) globalKeywords.add(k.toLowerCase());
    }
    // Always watch common macro keywords
    for (const k of ['trump', 'fed', 'etf', 'tariff', 'sec', 'war', 'oil']) {
      globalKeywords.add(k);
    }

    let latest: Array<{ title: string; summary?: string | null; publishedAt?: string }> =
      [];
    try {
      latest = (await this.news.latest(30)) as any;
    } catch (err) {
      this.logger.debug(`news latest: ${(err as Error).message}`);
      return { synced: 0 };
    }

    let synced = 0;
    for (const a of latest) {
      const text = `${a.title ?? ''} ${a.summary ?? ''}`;
      const matched = matchKeywords(text, [...globalKeywords]);
      if (!matched.length) continue;

      const since = new Date(Date.now() - 6 * 3600_000);
      const exists = await this.events.findOne({
        where: {
          kind: 'news',
          text: a.title,
          createdAt: MoreThan(since) as any,
        },
      });
      if (exists) continue;

      let refPrice: number | null = null;
      try {
        refPrice = await this.toobit.getMarkPrice('BTC-SWAP-USDT');
      } catch {
        /* ignore */
      }

      await this.events.save(
        this.events.create({
          source: 'news',
          sourceId: null,
          text: a.title,
          kind: 'news',
          matchedKeywords: matched,
          refPrice,
          symbol: 'BTC-SWAP-USDT',
          eventAt: a.publishedAt ? new Date(a.publishedAt) : new Date(),
        }),
      );
      synced += 1;
    }
    return { synced };
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async cronNews() {
    try {
      await this.syncNewsKeywords();
    } catch (err) {
      this.logger.warn(`news sync: ${(err as Error).message}`);
    }
  }

  async recentEvents(sinceMs: number, limit = 40) {
    const since = new Date(Date.now() - sinceMs);
    return this.events.find({
      where: { eventAt: MoreThan(since) },
      order: { eventAt: 'DESC' },
      take: limit,
    });
  }

  async eventsForKeywords(
    keywords: string[],
    sinceMs: number,
    afterId?: number | null,
  ) {
    const keys = keywords.map((k) => k.toLowerCase()).filter(Boolean);
    if (!keys.length) return [];
    const recent = await this.recentEvents(sinceMs, 80);
    return recent.filter((e) => {
      if (afterId && e.id <= afterId) return false;
      const hay = `${e.text} ${(e.matchedKeywords ?? []).join(' ')}`.toLowerCase();
      return keys.some((k) => hay.includes(k));
    });
  }
}

function matchKeywords(text: string, keywords: string[]) {
  const hay = text.toLowerCase();
  return (keywords ?? [])
    .map((k) => k.toLowerCase().trim())
    .filter((k) => k && hay.includes(k));
}

function randomSecret() {
  return randomBytes(16).toString('hex');
}
