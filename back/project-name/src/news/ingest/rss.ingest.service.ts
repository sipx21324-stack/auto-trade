import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { type AxiosInstance } from 'axios';
import { Repository } from 'typeorm';
import { NewsSource } from '../entities/news-source.entity';
import { NewsArticle } from '../entities/news-article.entity';
import { MVP_NEWS_SOURCES } from '../news.constants';
import {
  detectCategory,
  detectSymbols,
  hashUrl,
  heuristicImportance,
  heuristicSentiment,
  parseRssXml,
} from '../utils/rss.util';

const http: AxiosInstance = axios.create({
  timeout: 25_000,
  proxy: false,
  validateStatus: () => true,
  headers: {
    'User-Agent':
      'Mozilla/5.0 (compatible; CeloraxNewsBot/1.0; +https://celorax.com)',
    Accept: 'application/rss+xml, application/xml, text/xml, */*',
  },
});

@Injectable()
export class RssIngestService implements OnModuleInit {
  private readonly logger = new Logger(RssIngestService.name);

  constructor(
    @InjectRepository(NewsSource)
    private readonly sources: Repository<NewsSource>,
    @InjectRepository(NewsArticle)
    private readonly articles: Repository<NewsArticle>,
  ) {}

  async onModuleInit() {
    await this.ensureSources();
  }

  async ensureSources(): Promise<void> {
    for (const seed of MVP_NEWS_SOURCES) {
      const existing = await this.sources.findOne({
        where: { code: seed.code },
      });
      if (existing) {
        existing.name = seed.name;
        existing.url = seed.url;
        existing.type = seed.type;
        existing.category = seed.category;
        existing.priority = seed.priority;
        await this.sources.save(existing);
        continue;
      }
      await this.sources.save(
        this.sources.create({
          code: seed.code,
          name: seed.name,
          url: seed.url,
          type: seed.type,
          category: seed.category,
          priority: seed.priority,
          enabled: true,
          lastFetchedAt: null,
          lastError: null,
        }),
      );
    }
  }

  /** Crawl all enabled RSS sources. Returns insert counts. */
  async crawlAll(): Promise<{ sources: number; inserted: number; skipped: number }> {
    const list = await this.sources.find({
      where: { enabled: true, type: 'rss' },
      order: { priority: 'ASC' },
    });
    let inserted = 0;
    let skipped = 0;
    for (const src of list) {
      try {
        const result = await this.crawlSource(src);
        inserted += result.inserted;
        skipped += result.skipped;
      } catch (err) {
        const msg = (err as Error).message?.slice(0, 500) ?? 'unknown';
        this.logger.warn(`RSS ${src.code}: ${msg}`);
        src.lastError = msg;
        await this.sources.save(src);
      }
    }
    return { sources: list.length, inserted, skipped };
  }

  async crawlSource(
    src: NewsSource,
  ): Promise<{ inserted: number; skipped: number }> {
    const res = await http.get<string>(src.url, {
      responseType: 'text',
      transformResponse: [(d) => d],
    });
    if (res.status >= 400 || typeof res.data !== 'string') {
      throw new Error(`HTTP ${res.status} for ${src.url}`);
    }

    const items = parseRssXml(res.data);
    let inserted = 0;
    let skipped = 0;

    for (const item of items) {
      const hash = hashUrl(item.link);
      const exists = await this.articles.findOne({
        where: [{ hash }, { url: item.link }],
        select: { id: true },
      });
      if (exists) {
        skipped += 1;
        continue;
      }

      const blob = `${item.title} ${item.summary ?? ''}`;
      const symbols = detectSymbols(blob);
      const { sentiment, score } = heuristicSentiment(blob);
      const importance = heuristicImportance(blob, symbols);
      const category = detectCategory(blob, src.category);

      try {
        await this.articles.save(
          this.articles.create({
            title: item.title,
            summary: item.summary,
            content: null,
            url: item.link,
            image: item.image,
            source: item.sourceName ?? src.name,
            sourceCode: src.code,
            publishedAt: item.publishedAt,
            category,
            language: 'en',
            symbols,
            sentiment,
            importance,
            hash,
            aiEnriched: false,
            sentimentScore: score,
          }),
        );
        inserted += 1;
      } catch (err) {
        // Unique violation race — treat as skip
        const code = (err as { code?: string }).code;
        if (code === '23505') {
          skipped += 1;
          continue;
        }
        throw err;
      }
    }

    src.lastFetchedAt = new Date();
    src.lastError = null;
    await this.sources.save(src);
    this.logger.log(
      `RSS ${src.code}: +${inserted} new, ${skipped} dup, ${items.length} items`,
    );
    return { inserted, skipped };
  }
}
