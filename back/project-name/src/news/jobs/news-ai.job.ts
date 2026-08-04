import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NewsAiEnrichService } from '../ingest/news-ai.enrich.service';

@Injectable()
export class NewsAiJob {
  private readonly logger = new Logger(NewsAiJob.name);
  private running = false;

  constructor(private readonly enrich: NewsAiEnrichService) {}

  /** Every 3 minutes — optional AI summary/sentiment when keys exist. */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    if (process.env.NEWS_ENABLED === 'false') return;
    // Opt-in only — avoids burning AI credits when key/balance missing.
    if (process.env.NEWS_AI_ENABLED !== 'true') return;
    if (this.running) return;
    this.running = true;
    try {
      // Run lightly: only every 3rd minute wall-clock to avoid cost spikes
      const minute = new Date().getMinutes();
      if (minute % 3 !== 0) return;
      await this.enrich.enrichBatch(6);
    } catch (err) {
      this.logger.error(`AI news job failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
