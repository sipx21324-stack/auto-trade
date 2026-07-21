import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AutoSubscription } from './auto-subscription.entity';

const VALID_RESOLUTIONS = ['5', '30'];

@Injectable()
export class AutoSubscriptionService {
  constructor(
    @InjectRepository(AutoSubscription)
    private readonly repo: Repository<AutoSubscription>,
  ) {}

  /**
   * Activates auto-trading on `resolution` for the given user. Any other
   * active subscription belonging to the same user is paused first so only
   * one time-frame is active at a time.
   */
  async setAuto(
    userId: string,
    accountId: number,
    resolution: string,
    amount: number,
    leverage: number,
    riskPercent = 1,
  ): Promise<AutoSubscription> {
    if (!VALID_RESOLUTIONS.includes(resolution)) {
      throw new BadRequestException(`Invalid resolution. Allowed: ${VALID_RESOLUTIONS.join(', ')}`);
    }
    if (riskPercent <= 0 || riskPercent > 10) {
      throw new BadRequestException('riskPercent must be between 0.01 and 10');
    }
    if (amount < 0) {
      throw new BadRequestException('Amount must be >= 0');
    }
    if (leverage < 1 || leverage > 100) {
      throw new BadRequestException('Leverage must be between 1 and 100');
    }

    // Pause any other active subscriptions for this user (keep only one active).
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ status: 'PAUSED' })
      .where('userId = :userId AND status = :status AND resolution != :resolution', {
        userId,
        status: 'ACTIVE',
        resolution,
      })
      .execute();

    // Upsert: look for an existing sub on this resolution for this user.
    let sub = await this.repo.findOne({ where: { userId, resolution } });

    if (sub) {
      sub.accountId = accountId;
      sub.amount = amount;
      sub.leverage = leverage;
      sub.riskPercent = riskPercent;
      sub.status = 'ACTIVE';
    } else {
      sub = this.repo.create({
        userId,
        accountId,
        resolution,
        amount,
        leverage,
        riskPercent,
        status: 'ACTIVE',
      });
    }

    return this.repo.save(sub);
  }

  /** Pauses the auto subscription for a given user+resolution. */
  async stopAuto(userId: string, resolution: string): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ status: 'PAUSED' })
      .where('userId = :userId AND resolution = :resolution AND status = :status', {
        userId,
        resolution,
        status: 'ACTIVE',
      })
      .execute();
  }

  /** Returns all subscriptions for a user (admin or self). */
  async findByUser(userId: string): Promise<AutoSubscription[]> {
    return this.repo.find({ where: { userId }, order: { createdAt: 'DESC' } });
  }

  /** Lists every subscription across every user (admin view). */
  async findAll(): Promise<AutoSubscription[]> {
    return this.repo.find({ order: { resolution: 'ASC', createdAt: 'DESC' } });
  }

  /** Used later by the auto-trading engine. */
  async findActiveByResolution(resolution: string): Promise<AutoSubscription[]> {
    return this.repo.find({ where: { resolution, status: 'ACTIVE' } });
  }
}