import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FundingService } from './funding.service';

@Injectable()
export class FundingSyncService {
  private readonly logger = new Logger(FundingSyncService.name);
  private running = false;

  constructor(private readonly funding: FundingService) {}

  /** Sync challenge equity / DD / pass-fail every minute */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const n = await this.funding.syncAllActive();
      if (n > 0) {
        this.logger.debug(`Synced ${n} funding challenge(s)`);
      }
    } catch (err) {
      this.logger.warn(`funding sync tick failed: ${String(err)}`);
    } finally {
      this.running = false;
    }
  }
}
