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
      // Demo path — clear any stale real-prepare state
      if (sub.prepareStatus === 'preparing') {
        /* keep preparing if somehow mid-flight */
      } else if (sub.prepareStatus !== 'ready') {
        sub.prepareStatus = 'idle';
        sub.prepareError = null;
      }
    } else {
      sub = this.repo.create({
        userId,
        accountId,
        resolution,
        amount,
        leverage,
        riskPercent,
        status: 'ACTIVE',
        prepareStatus: 'idle',
      });
    }

    return this.repo.save(sub);
  }

  /** Upsert row for real prepare (status stays PAUSED until ready). */
  async upsertPreparing(
    userId: string,
    accountId: number,
    resolution: string,
    riskPercent: number,
    allocateUsd: number,
  ): Promise<AutoSubscription> {
    if (!VALID_RESOLUTIONS.includes(resolution)) {
      throw new BadRequestException(
        `Invalid resolution. Allowed: ${VALID_RESOLUTIONS.join(', ')}`,
      );
    }

    await this.repo
      .createQueryBuilder()
      .update()
      .set({ status: 'PAUSED' })
      .where(
        'userId = :userId AND status = :status AND resolution != :resolution',
        { userId, status: 'ACTIVE', resolution },
      )
      .execute();

    let sub = await this.repo.findOne({ where: { userId, resolution } });

    // Already mid-flight for this account — do NOT wipe checkpoints (would risk double deposit).
    if (
      sub &&
      sub.prepareStatus === 'preparing' &&
      sub.accountId === accountId
    ) {
      sub.riskPercent = riskPercent;
      return this.repo.save(sub);
    }

    if (sub) {
      sub.accountId = accountId;
      sub.riskPercent = riskPercent;
      sub.amount = 0;
      sub.leverage = 1;
      sub.status = 'PAUSED';
      sub.prepareStatus = 'preparing';
      sub.prepareStage = 'queued';
      sub.prepareDepositTxId = null;
      sub.prepareSpotBefore = null;
      sub.prepareFutBefore = null;
      sub.prepareAmountToFut = null;
      sub.allocateUsd = allocateUsd;
      sub.creditedUsd = null;
      sub.feeUsd = null;
      sub.prepareError = null;
      sub.preparedAt = null;
    } else {
      sub = this.repo.create({
        userId,
        accountId,
        resolution,
        amount: 0,
        leverage: 1,
        riskPercent,
        status: 'PAUSED',
        prepareStatus: 'preparing',
        prepareStage: 'queued',
        prepareDepositTxId: null,
        prepareSpotBefore: null,
        prepareFutBefore: null,
        prepareAmountToFut: null,
        allocateUsd,
        creditedUsd: null,
        feeUsd: null,
        prepareError: null,
        preparedAt: null,
      });
    }
    return this.repo.save(sub);
  }

  /** Rows waiting on / mid Toobit prepare (for sweeper + serial queue). */
  async findPreparing(limit = 50): Promise<AutoSubscription[]> {
    return this.repo.find({
      where: { prepareStatus: 'preparing' },
      order: { updatedAt: 'ASC' },
      take: limit,
    });
  }

  async saveSub(sub: AutoSubscription): Promise<AutoSubscription> {
    return this.repo.save(sub);
  }

  async findByUserResolution(
    userId: string,
    resolution: string,
  ): Promise<AutoSubscription | null> {
    return this.repo.findOne({ where: { userId, resolution } });
  }

  async findById(id: number): Promise<AutoSubscription | null> {
    return this.repo.findOne({ where: { id } });
  }

  /** Pauses the auto subscription for a given user+resolution. */
  async stopAuto(userId: string, resolution: string): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ status: 'PAUSED' })
      .where('userId = :userId AND resolution = :resolution', {
        userId,
        resolution,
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

  /**
   * Admin report: subscriptions joined with account metadata.
   * Pass accountType='real' to exclude demo paper accounts.
   */
  async findAdminReport(
    accountType: 'real' | 'demo' | 'all' = 'all',
  ): Promise<
    Array<
      AutoSubscription & {
        accountType: string;
        accountLabel: string;
        accountBalance: number;
        accountFrozen: number;
        userEmail: string | null;
        userName: string | null;
        openBets: number;
        liveArmed: boolean;
      }
    >
  > {
    // Two-step keeps TypeORM column naming simple and avoids raw-alias quirks.
    const accountRows: Array<{
      id: number;
      type: string;
      label: string;
      balance: string | number;
      frozenBalance: string | number;
      userId: number;
    }> = await this.repo.manager.query(
      accountType === 'all'
        ? `SELECT id, type, label, balance, "frozenBalance", "userId" FROM accounts`
        : `SELECT id, type, label, balance, "frozenBalance", "userId" FROM accounts WHERE type = $1`,
      accountType === 'all' ? [] : [accountType],
    );

    if (accountRows.length === 0) return [];

    const byId = new Map(
      accountRows.map((a) => [
        Number(a.id),
        {
          accountType: String(a.type),
          accountLabel: String(a.label ?? ''),
          accountBalance: Number(a.balance ?? 0),
          accountFrozen: Number(a.frozenBalance ?? 0),
          ownerUserId: Number(a.userId),
        },
      ]),
    );
    const ids = [...byId.keys()];

    const ownerIds = [
      ...new Set(
        [...byId.values()]
          .map((a) => a.ownerUserId)
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];

    const userById = new Map<
      number,
      { email: string | null; name: string | null }
    >();
    if (ownerIds.length > 0) {
      const users: Array<{ id: number; email: string; name: string }> =
        await this.repo.manager.query(
          `SELECT id, email, name FROM users WHERE id = ANY($1::int[])`,
          [ownerIds],
        );
      for (const u of users) {
        userById.set(Number(u.id), {
          email: u.email ? String(u.email) : null,
          name: u.name ? String(u.name) : null,
        });
      }
    }

    const subs = await this.repo
      .createQueryBuilder('s')
      .where('s.accountId IN (:...ids)', { ids })
      .orderBy('s.updatedAt', 'DESC')
      .getMany();

    const missingUserIds = [
      ...new Set(
        subs
          .map((s) => {
            const m = /^u:(\d+)$/.exec(s.userId);
            return m ? Number(m[1]) : null;
          })
          .filter(
            (id): id is number =>
              id != null && id > 0 && !userById.has(id),
          ),
      ),
    ];
    if (missingUserIds.length > 0) {
      const extra: Array<{ id: number; email: string; name: string }> =
        await this.repo.manager.query(
          `SELECT id, email, name FROM users WHERE id = ANY($1::int[])`,
          [missingUserIds],
        );
      for (const u of extra) {
        userById.set(Number(u.id), {
          email: u.email ? String(u.email) : null,
          name: u.name ? String(u.name) : null,
        });
      }
    }

    const openByAccount = new Map<number, number>();
    const openRows: Array<{ accountId: number; cnt: string }> =
      await this.repo.manager.query(
        `SELECT "accountId" as "accountId", COUNT(*)::text as cnt
         FROM bet
         WHERE status = 'OPEN' AND "accountId" = ANY($1::int[])
         GROUP BY "accountId"`,
        [ids],
      );
    for (const r of openRows) {
      openByAccount.set(Number(r.accountId), Number(r.cnt) || 0);
    }

    return subs.map((s) => {
      const acc = byId.get(Number(s.accountId));
      const user = acc ? userById.get(acc.ownerUserId) : undefined;
      // Fallback: parse u:<id> from subscription userId
      let email = user?.email ?? null;
      let name = user?.name ?? null;
      if (!email) {
        const m = /^u:(\d+)$/.exec(s.userId);
        if (m) {
          const u = userById.get(Number(m[1]));
          email = u?.email ?? null;
          name = name ?? u?.name ?? null;
        }
      }
      const openBets = openByAccount.get(Number(s.accountId)) ?? 0;
      return {
        ...s,
        accountType: acc?.accountType ?? '',
        accountLabel: acc?.accountLabel ?? '',
        accountBalance: acc?.accountBalance ?? 0,
        accountFrozen: acc?.accountFrozen ?? 0,
        userEmail: email,
        userName: name,
        openBets,
        /** Armed for next signal OR currently in an open auto trade. */
        liveArmed:
          s.prepareStatus === 'ready' &&
          Number(s.creditedUsd ?? 0) > 0 &&
          (s.status === 'ACTIVE' || openBets > 0),
      };
    });
  }

  /** Used later by the auto-trading engine. */
  async findActiveByResolution(resolution: string): Promise<AutoSubscription[]> {
    return this.repo.find({ where: { resolution, status: 'ACTIVE' } });
  }
}