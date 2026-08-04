import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NewsArticle } from './entities/news-article.entity';
import { NewsSource } from './entities/news-source.entity';
import { MarketSentiment } from './entities/market-sentiment.entity';
import { EconomicEvent } from './entities/economic-event.entity';
import { ListNewsQueryDto } from './dto/list-news.query.dto';
import { RssIngestService } from './ingest/rss.ingest.service';
import { SentimentIngestService } from './ingest/sentiment.ingest.service';
import { NewsAiEnrichService } from './ingest/news-ai.enrich.service';

@Injectable()
export class NewsService {
  constructor(
    @InjectRepository(NewsArticle)
    private readonly articles: Repository<NewsArticle>,
    @InjectRepository(NewsSource)
    private readonly sources: Repository<NewsSource>,
    @InjectRepository(MarketSentiment)
    private readonly sentiment: Repository<MarketSentiment>,
    @InjectRepository(EconomicEvent)
    private readonly events: Repository<EconomicEvent>,
    private readonly rss: RssIngestService,
    private readonly sentimentIngest: SentimentIngestService,
    private readonly aiEnrich: NewsAiEnrichService,
  ) {}

  async list(query: ListNewsQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const qb = this.articles
      .createQueryBuilder('a')
      .orderBy('a.publishedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.category) {
      qb.andWhere('a.category = :category', { category: query.category });
    }
    if (query.sentiment) {
      qb.andWhere('a.sentiment = :sentiment', { sentiment: query.sentiment });
    }
    if (query.source) {
      qb.andWhere('(a.sourceCode = :source OR a.source ILIKE :sourceLike)', {
        source: query.source,
        sourceLike: `%${query.source}%`,
      });
    }
    if (query.symbol) {
      qb.andWhere(`a.symbols @> :symJson`, {
        symJson: JSON.stringify([query.symbol.toUpperCase()]),
      });
    }
    if (query.q) {
      qb.andWhere('(a.title ILIKE :q OR a.summary ILIKE :q)', {
        q: `%${query.q}%`,
      });
    }

    const [items, total] = await qb.getManyAndCount();
    return {
      items: items.map((a) => this.toView(a)),
      total,
      page,
      limit,
      pages: Math.ceil(total / limit) || 1,
    };
  }

  async latest(limit = 20) {
    const items = await this.articles.find({
      order: { publishedAt: 'DESC' },
      take: Math.min(limit, 50),
    });
    return items.map((a) => this.toView(a));
  }

  async trending(limit = 20) {
    const since = new Date(Date.now() - 48 * 3600_000);
    const items = await this.articles
      .createQueryBuilder('a')
      .where('a.publishedAt >= :since', { since })
      .andWhere(`a.importance IN ('high','critical')`)
      .orderBy('a.publishedAt', 'DESC')
      .take(Math.min(limit, 50))
      .getMany();
    return items.map((a) => this.toView(a));
  }

  async byCategory(category: string, limit = 30) {
    const items = await this.articles.find({
      where: { category },
      order: { publishedAt: 'DESC' },
      take: Math.min(limit, 50),
    });
    return items.map((a) => this.toView(a));
  }

  async getById(id: number) {
    const row = await this.articles.findOne({ where: { id } });
    if (!row) throw new NotFoundException(`News #${id} not found`);
    return this.toView(row);
  }

  async fearGreed() {
    const latest = await this.sentiment.find({
      order: { createdAt: 'DESC' },
      take: 1,
    });
    const row = latest[0] ?? null;
    if (!row) {
      return {
        value: null,
        classification: null,
        btcDominance: null,
        ethDominance: null,
        totalMarketcap: null,
        totalVolume24h: null,
        trending: null,
        createdAt: null,
      };
    }
    return {
      value: row.fearGreed,
      classification: row.classification,
      btcDominance: row.btcDominance,
      ethDominance: row.ethDominance,
      totalMarketcap: row.totalMarketcap,
      totalVolume24h: row.totalVolume24h,
      trending: row.trending,
      createdAt: row.createdAt,
    };
  }

  async economicCalendar(days = 7) {
    const from = new Date();
    from.setHours(0, 0, 0, 0);
    const to = new Date(from.getTime() + days * 86400_000);
    const items = await this.events
      .createQueryBuilder('e')
      .where('e.eventTime BETWEEN :from AND :to', { from, to })
      .orderBy('e.eventTime', 'ASC')
      .getMany();
    return {
      items: items.map((e) => ({
        id: e.id,
        country: e.country,
        event: e.event,
        actual: e.actual,
        forecast: e.forecast,
        previous: e.previous,
        importance: e.importance,
        time: e.eventTime,
        currency: e.currency,
      })),
      note:
        items.length === 0
          ? 'Economic calendar ingest is scaffolded — connect TradingEconomics/FRED later.'
          : undefined,
    };
  }

  async listSources() {
    return this.sources.find({ order: { priority: 'ASC' } });
  }

  async ingestNow() {
    const rss = await this.rss.crawlAll();
    const sentiment = await this.sentimentIngest.ingest();
    let ai = 0;
    // Opt-in: heuristic sentiment already applied on RSS ingest.
    if (process.env.NEWS_AI_ENABLED === 'true') {
      ai = await this.aiEnrich.enrichBatch(10);
    }
    return {
      rss,
      sentiment: sentiment
        ? { fearGreed: sentiment.fearGreed, classification: sentiment.classification }
        : null,
      aiEnriched: ai,
    };
  }

  private toView(a: NewsArticle) {
    return {
      id: a.id,
      title: a.title,
      summary: a.summary,
      content: a.content,
      url: a.url,
      image: a.image,
      source: a.source,
      sourceCode: a.sourceCode,
      publishedAt: a.publishedAt,
      category: a.category,
      language: a.language,
      symbols: a.symbols ?? [],
      sentiment: a.sentiment,
      sentimentScore: a.sentimentScore,
      importance: a.importance,
      aiEnriched: a.aiEnriched,
      createdAt: a.createdAt,
    };
  }
}
