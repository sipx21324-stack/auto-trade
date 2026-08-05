import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NewsService } from '../../news/news.service';
import { KnowledgeService, type KnowledgeDoc } from './knowledge.service';

const GUIDE_DOCS: KnowledgeDoc[] = [
  {
    title: 'قوانین ریسک معاملاتی CELORAX',
    locale: 'fa',
    tags: ['rules', 'risk', 'exchange'],
    body: 'معاملات اهرمی ریسک از دست دادن کل موجودی را دارد. place_order از طریق AI فقط روی حساب دمو مجاز است مگر تأیید جداگانه در UI. همیشه تأیید کاربر برای سفارش و برداشت الزامی است. توصیه AI سیگنال تضمینی نیست.',
  },
  {
    title: 'CELORAX trading risk rules',
    locale: 'en',
    tags: ['rules', 'risk', 'exchange'],
    body: 'Leveraged trading can wipe the account. AI place_order is demo-only unless confirmed in the trading UI. User confirmation is required for orders and withdrawals. AI advice is not a guaranteed signal.',
  },
  {
    title: 'راهنمای فیوچرز دمو و پیپر تریدینگ',
    locale: 'fa',
    tags: ['guide', 'demo', 'paper'],
    body: 'حساب Demo برای تمرین بدون ریسک واقعی است. استراتژی‌های Lean پس از verdict=deploy_demo می‌توانند روی دمو دیپلوی شوند. موجودی دمو قابل برداشت نیست.',
  },
  {
    title: 'Daily market briefing template',
    locale: 'en',
    tags: ['analysis', 'daily'],
    body: 'A daily briefing should cover: overnight movers, Fear & Greed, top headlines, BTC/ETH structure, and one risk reminder. Prefer RAG hits from news_* tags when answering "امروز بازار چطوره".',
  },
];

/**
 * Ingests news + guides into Qdrant so Copilot RAG covers more than FAQ.
 */
@Injectable()
export class NewsRagService implements OnModuleInit {
  private readonly logger = new Logger(NewsRagService.name);

  constructor(
    private readonly knowledge: KnowledgeService,
    @Optional() private readonly news?: NewsService,
  ) {}

  onModuleInit() {
    setTimeout(() => {
      void this.seedGuides().catch((e) =>
        this.logger.warn(`guide seed: ${(e as Error).message}`),
      );
      void this.ingestLatestNews(30).catch((e) =>
        this.logger.warn(`news rag init: ${(e as Error).message}`),
      );
    }, 12_000);
  }

  async seedGuides(): Promise<number> {
    return this.knowledge.upsertDocs(GUIDE_DOCS);
  }

  async ingestLatestNews(limit = 40): Promise<{ upserted: number }> {
    if (!this.news) return { upserted: 0 };
    const rows = await this.news.latest(Math.min(80, Math.max(5, limit)));
    const docs: KnowledgeDoc[] = (rows ?? []).map((a) => {
      const symbols = Array.isArray(a.symbols) ? a.symbols.join(',') : '';
      const body = [
        a.summary || '',
        (a.content || '').slice(0, 1200),
        `source=${a.source}`,
        `sentiment=${a.sentiment}`,
        `importance=${a.importance}`,
        symbols ? `symbols=${symbols}` : '',
        a.publishedAt ? `published=${new Date(a.publishedAt).toISOString()}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        id: undefined,
        title: `News: ${a.title}`.slice(0, 200),
        body: body.slice(0, 2500),
        locale: a.language === 'fa' ? 'fa' : a.language === 'en' ? 'en' : 'both',
        tags: [
          'news',
          a.category || 'crypto',
          a.sentiment || 'unknown',
          ...(Array.isArray(a.symbols) ? a.symbols.slice(0, 4).map((s) => String(s).toLowerCase()) : []),
        ],
      };
    });
    if (!docs.length) return { upserted: 0 };
    const upserted = await this.knowledge.upsertDocs(docs);
    this.logger.log(`News RAG upserted ${upserted} articles`);
    return { upserted };
  }

  /** Hourly refresh of headline vectors */
  @Cron(CronExpression.EVERY_HOUR)
  async cronIngest() {
    try {
      await this.ingestLatestNews(25);
    } catch (err) {
      this.logger.warn(`news rag cron: ${(err as Error).message}`);
    }
  }
}
