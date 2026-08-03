import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { StakingService } from './staking.service';

@Injectable()
export class StakingRewardJob {
  private readonly logger = new Logger(StakingRewardJob.name);
  private running = false;

  constructor(private readonly staking: StakingService) {}

  /** Hourly — accrues at most once per UTC day per position. */
  @Cron(CronExpression.EVERY_HOUR)
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.staking.accrueRewards();
      if (result.rewarded > 0) {
        this.logger.log(
          `Staking rewards: processed=${result.processed} rewarded=${result.rewarded}`,
        );
      }
    } catch (err) {
      this.logger.error(`Staking reward job failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
