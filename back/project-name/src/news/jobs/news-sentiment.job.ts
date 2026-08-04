import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SentimentIngestService } from '../ingest/sentiment.ingest.service';

@Injectable()
export class NewsSentimentJob {
  private readonly logger = new Logger(NewsSentimentJob.name);
  private running = false;

  constructor(private readonly sentiment: SentimentIngestService) {}

  /** Every 15 minutes — Fear & Greed + CoinGecko snapshot. */
  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick() {
    if (process.env.NEWS_ENABLED === 'false') return;
    if (this.running) return;
    this.running = true;
    try {
      await this.sentiment.ingest();
    } catch (err) {
      this.logger.error(`Sentiment job failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
