import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RssIngestService } from '../ingest/rss.ingest.service';

@Injectable()
export class NewsRssJob {
  private readonly logger = new Logger(NewsRssJob.name);
  private running = false;

  constructor(private readonly rss: RssIngestService) {}

  /** Every 5 minutes — crawl free RSS feeds. */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async tick() {
    if (process.env.NEWS_ENABLED === 'false') return;
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.rss.crawlAll();
      if (result.inserted > 0) {
        this.logger.log(
          `RSS crawl: sources=${result.sources} +${result.inserted} skipped=${result.skipped}`,
        );
      }
    } catch (err) {
      this.logger.error(`RSS job failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
