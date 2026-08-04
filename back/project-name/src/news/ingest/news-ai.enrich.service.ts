import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { OpenRouterService } from '../../ai/openrouter.service';
import {
  NewsArticle,
  NewsImportance,
  NewsSentiment,
} from '../entities/news-article.entity';

const BATCH = 8;

@Injectable()
export class NewsAiEnrichService {
  private readonly logger = new Logger(NewsAiEnrichService.name);
  private failStreak = 0;
  private cooldownUntil = 0;

  constructor(
    @InjectRepository(NewsArticle)
    private readonly articles: Repository<NewsArticle>,
    private readonly ai: OpenRouterService,
  ) {}

  async enrichBatch(limit = BATCH): Promise<number> {
    if (!this.ai.isConfigured) return 0;
    if (Date.now() < this.cooldownUntil) return 0;

    const rows = await this.articles.find({
      where: { aiEnriched: false },
      order: { publishedAt: 'DESC' },
      take: Math.min(limit, 20),
    });
    if (!rows.length) return 0;

    let done = 0;
    for (const row of rows) {
      try {
        const enriched = await this.classify(row);
        if (!enriched) {
          row.aiEnriched = true; // avoid infinite retry on empty
          await this.articles.save(row);
          continue;
        }
        row.summary = enriched.summary || row.summary;
        row.sentiment = enriched.sentiment;
        row.sentimentScore = enriched.sentimentScore;
        row.importance = enriched.importance;
        row.symbols = enriched.symbols.length ? enriched.symbols : row.symbols;
        if (enriched.category) row.category = enriched.category;
        row.aiEnriched = true;
        await this.articles.save(row);
        done += 1;
        this.failStreak = 0;
      } catch (err) {
        this.failStreak += 1;
        this.logger.warn(
          `AI enrich #${row.id}: ${(err as Error).message?.slice(0, 200)}`,
        );
        if (this.failStreak >= 3) {
          this.cooldownUntil = Date.now() + 30 * 60_000;
          this.logger.warn(
            'AI news enrich paused 30m after repeated failures (check API balance/keys)',
          );
          break;
        }
      }
    }
    if (done) this.logger.log(`AI enriched ${done}/${rows.length} articles`);
    return done;
  }

  private async classify(row: NewsArticle): Promise<{
    summary: string;
    sentiment: NewsSentiment;
    sentimentScore: number;
    importance: NewsImportance;
    symbols: string[];
    category: string | null;
  } | null> {
    const system = `You classify financial news for a crypto/forex exchange.
Return ONLY valid JSON with keys:
summary (string, max 240 chars),
sentiment ("bullish"|"bearish"|"neutral"),
sentimentScore (number -1..1),
importance ("low"|"medium"|"high"|"critical"),
symbols (string[] of tickers like BTC,ETH),
category ("crypto"|"forex"|"stocks"|"economy"|"politics"|"other").`;

    const user = `Title: ${row.title}
Source: ${row.source}
URL: ${row.url}
Excerpt: ${(row.summary ?? '').slice(0, 800)}`;

    const res = await this.ai.prompt(system, user, {
      maxTokens: 400,
      temperature: 0.2,
      responseFormat: { type: 'json_object' },
    });

    const raw = res.content?.trim();
    if (!raw) return null;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      const m = raw.match(/\{[\s\S]*\}/);
      if (!m) return null;
      parsed = JSON.parse(m[0]) as Record<string, unknown>;
    }

    const sentimentRaw = String(parsed.sentiment ?? 'neutral').toLowerCase();
    const sentiment: NewsSentiment =
      sentimentRaw === 'bullish' || sentimentRaw === 'bearish'
        ? sentimentRaw
        : 'neutral';

    const importanceRaw = String(parsed.importance ?? 'medium').toLowerCase();
    const importance: NewsImportance = (
      ['low', 'medium', 'high', 'critical'] as const
    ).includes(importanceRaw as NewsImportance)
      ? (importanceRaw as NewsImportance)
      : 'medium';

    const symbols = Array.isArray(parsed.symbols)
      ? parsed.symbols
          .map((s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''))
          .filter((s) => s.length >= 2 && s.length <= 10)
          .slice(0, 12)
      : [];

    const score = Number(parsed.sentimentScore);
    return {
      summary: String(parsed.summary ?? '').slice(0, 500),
      sentiment,
      sentimentScore: Number.isFinite(score)
        ? Math.max(-1, Math.min(1, score))
        : 0,
      importance,
      symbols,
      category: parsed.category ? String(parsed.category).slice(0, 32) : null,
    };
  }

  /** Pending count for health/admin. */
  async pendingCount(): Promise<number> {
    return this.articles.count({
      where: { aiEnriched: false, summary: IsNull() },
    });
  }
}
