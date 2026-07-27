import { Injectable, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { AutoSubscription, PrepareStatus } from './auto-subscription.entity';

const VALID_RESOLUTIONS = ['5', '30'];

const PREPARE_RANK: Record<string, number> = {
  ready: 4,
  preparing: 3,
  failed: 2,
  idle: 1,
};

@Injectable()
export class AutoSubscriptionService implements OnModuleInit {
  private readonly logger = new Logger(AutoSubscriptionService.name);

  constructor(
    @InjectRepository(AutoSubscription)
    private readonly repo: Repository<AutoSubscription>,
  ) {}

  /**
   * Collapse legacy duplicate / orphaned rows, then enforce unique indexes so
   * Start Auto can never create two rows for one user+TF or one account+TF.
   */
  async onModuleInit(): Promise<void> {
    try {
      const orphansFixed = await this.repairOrphanedSubs();
      if (orphansFixed > 0) {
        this.logger.warn(
          `[AUTO-SUB] Repaired ${orphansFixed} orphaned auto_subscriptions row(s)`,
        );
      }
      const removed = await this.dedupeAll();
      if (removed > 0) {
        this.logger.warn(
          `[AUTO-SUB] Removed ${removed} duplicate auto_subscriptions row(s)`,
        );
      }
      await this.repo.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auto_subscriptions_user_resolution"
        ON auto_subscriptions ("userId", resolution)
      `);
      await this.repo.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS "UQ_auto_subscriptions_account_resolution"
        ON auto_subscriptions ("accountId", resolution)
      `);
    } catch (err) {
      this.logger.error(
        `[AUTO-SUB] Dedupe / unique index failed: ${(err as Error).message}`,
      );
    }
  }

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

    return this.withAccountResolutionLock(accountId, resolution, async (em) => {
      await em
        .createQueryBuilder()
        .update(AutoSubscription)
        .set({ status: 'PAUSED' })
        .where(
          'userId = :userId AND status = :status AND resolution != :resolution',
          { userId, status: 'ACTIVE', resolution },
        )
        .execute();

      let sub = await this.findOneForUpsert(em, userId, accountId, resolution);

      if (sub) {
        sub.userId = userId;
        sub.accountId = accountId;
        sub.amount = amount;
        sub.leverage = leverage;
        sub.riskPercent = riskPercent;
        sub.status = 'ACTIVE';
        if (sub.prepareStatus === 'preparing') {
          /* keep preparing if somehow mid-flight */
        } else if (sub.prepareStatus !== 'ready') {
          sub.prepareStatus = 'idle';
          sub.prepareError = null;
        }
      } else {
        sub = em.create(AutoSubscription, {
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

      return em.save(sub);
    });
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

    return this.withAccountResolutionLock(accountId, resolution, async (em) => {
      await em
        .createQueryBuilder()
        .update(AutoSubscription)
        .set({ status: 'PAUSED' })
        .where(
          'userId = :userId AND status = :status AND resolution != :resolution',
          { userId, status: 'ACTIVE', resolution },
        )
        .execute();

      let sub = await this.findOneForUpsert(em, userId, accountId, resolution);

      // Already mid-flight for this account — do NOT wipe checkpoints (would risk double deposit).
      if (
        sub &&
        sub.prepareStatus === 'preparing' &&
        sub.accountId === accountId
      ) {
        sub.userId = userId;
        sub.riskPercent = riskPercent;
        return em.save(sub);
      }

      if (sub) {
        sub.userId = userId;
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
        sub = em.create(AutoSubscription, {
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
      return em.save(sub);
    });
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
    const rows = await this.repo.find({
      where: { userId, resolution },
      order: { id: 'ASC' },
    });
    if (rows.length <= 1) return rows[0] ?? null;
    // Defensive: collapse any race leftovers before unique index landed.
    await this.mergeDuplicates(rows);
    return this.repo.findOne({ where: { userId, resolution }, order: { id: 'ASC' } });
  }

  /**
   * Resolve the sub for an account+TF, claiming/fixing ownership to `userId`
   * when a legacy orphan (wrong userId) sits on this account.
   */
  async findByAccountResolution(
    accountId: number,
    resolution: string,
    userId: string,
  ): Promise<AutoSubscription | null> {
    const onAccount = await this.repo.find({
      where: { accountId, resolution },
      order: { id: 'ASC' },
    });
    if (onAccount.length === 0) {
      return this.findByUserResolution(userId, resolution);
    }
    if (onAccount.length > 1 || onAccount.some((s) => s.userId !== userId)) {
      return this.repo.manager.transaction(async (em) => {
        for (const s of onAccount) {
          s.userId = userId;
          s.accountId = accountId;
        }
        await this.mergeDuplicatesInTx(em, onAccount);
        return em.findOne(AutoSubscription, {
          where: { accountId, resolution },
        });
      });
    }
    return onAccount[0];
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
        /** On-chain USDT still sitting on our HD deposit wallets (sum). */
        walletOnChainUsdt: number | null;
        /** How much was allocated / sent toward Toobit for this prepare. */
        toobitSentUsd: number | null;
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

    let subs = await this.repo
      .createQueryBuilder('s')
      .where('s.accountId IN (:...ids)', { ids })
      .orderBy('s.updatedAt', 'DESC')
      .getMany();

    // Drop rows whose userId does not match the account owner (admin leak / legacy).
    subs = subs.filter((s) => {
      const acc = byId.get(Number(s.accountId));
      if (!acc) return false;
      return s.userId === `u:${acc.ownerUserId}`;
    });

    // One row per accountId+resolution — never show dupes in admin.
    subs = this.pickCanonicalSubs(subs);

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

    type ReportRow = AutoSubscription & {
      accountType: string;
      accountLabel: string;
      accountBalance: number;
      accountFrozen: number;
      userEmail: string | null;
      userName: string | null;
      openBets: number;
      liveArmed: boolean;
      walletOnChainUsdt: number | null;
      toobitSentUsd: number | null;
    };

    const rows: ReportRow[] = subs.map((s) => {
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
      const credited = s.creditedUsd != null ? Number(s.creditedUsd) : null;
      const allocate = s.allocateUsd != null ? Number(s.allocateUsd) : null;
      const toobitSentUsd =
        credited != null && credited > 0
          ? credited
          : allocate != null && allocate > 0
            ? allocate
            : null;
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
        walletOnChainUsdt: null, // filled by controller via WalletService
        toobitSentUsd,
      };
    });

    // Real accounts with balance > 0 but no subscription yet — still list
    // so admin can Start Auto without them vanishing after Stop.
    const covered = new Set(subs.map((s) => Number(s.accountId)));
    const now = new Date();
    for (const [accountId, acc] of byId) {
      if (covered.has(accountId)) continue;
      if (acc.accountType !== 'real') continue;
      if (!(acc.accountBalance > 0)) continue;
      const user = userById.get(acc.ownerUserId);
      const openBets = openByAccount.get(accountId) ?? 0;
      rows.push({
        id: -accountId,
        userId: `u:${acc.ownerUserId}`,
        accountId,
        resolution: '30',
        amount: 0,
        riskPercent: 1,
        leverage: 1,
        status: 'PAUSED',
        prepareStatus: 'idle',
        prepareStage: null,
        prepareDepositTxId: null,
        prepareSpotBefore: null,
        prepareFutBefore: null,
        prepareAmountToFut: null,
        allocateUsd: null,
        creditedUsd: null,
        feeUsd: null,
        prepareError: null,
        preparedAt: null,
        createdAt: now,
        updatedAt: now,
        accountType: acc.accountType,
        accountLabel: acc.accountLabel,
        accountBalance: acc.accountBalance,
        accountFrozen: acc.accountFrozen,
        userEmail: user?.email ?? null,
        userName: user?.name ?? null,
        openBets,
        liveArmed: false,
        walletOnChainUsdt: null,
        toobitSentUsd: null,
      } as ReportRow);
    }

    // ACTIVE / live first, then higher balance — keep paused startable rows visible.
    rows.sort((a, b) => {
      const aLive = a.liveArmed || a.status === 'ACTIVE' ? 1 : 0;
      const bLive = b.liveArmed || b.status === 'ACTIVE' ? 1 : 0;
      if (bLive !== aLive) return bLive - aLive;
      return Number(b.accountBalance ?? 0) - Number(a.accountBalance ?? 0);
    });

    return rows;
  }

  /** Used later by the auto-trading engine. */
  async findActiveByResolution(resolution: string): Promise<AutoSubscription[]> {
    const rows = await this.repo.find({
      where: { resolution, status: 'ACTIVE' },
    });
    // Collapse same-account and same-user dupes before opening trades.
    const canonical = this.pickCanonicalSubs(rows);
    const out: AutoSubscription[] = [];
    const seenAccount = new Set<number>();
    for (const s of canonical) {
      if (seenAccount.has(s.accountId)) continue;
      seenAccount.add(s.accountId);
      out.push(s);
    }
    return out;
  }

  // ─── uniqueness helpers ───────────────────────────────────────────────

  private async withAccountResolutionLock<T>(
    accountId: number,
    resolution: string,
    fn: (em: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.repo.manager.transaction(async (em) => {
      await em.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
        `auto_sub:acc:${accountId}:${resolution}`,
      ]);
      return fn(em);
    });
  }

  /**
   * Find the row to upsert: prefer owner's (userId+resolution), else claim any
   * row already on this accountId+resolution (fixes admin-owned orphans).
   */
  private async findOneForUpsert(
    em: EntityManager,
    userId: string,
    accountId: number,
    resolution: string,
  ): Promise<AutoSubscription | null> {
    const byUser = await em.find(AutoSubscription, {
      where: { userId, resolution },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const byAccount = await em.find(AutoSubscription, {
      where: { accountId, resolution },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });

    const merged = new Map<number, AutoSubscription>();
    for (const s of [...byUser, ...byAccount]) merged.set(s.id, s);
    const rows = [...merged.values()];
    if (rows.length === 0) return null;
    if (rows.length === 1) {
      const only = rows[0];
      only.userId = userId;
      only.accountId = accountId;
      return only;
    }
    // Keep best, force correct owner+account, drop the rest.
    for (const s of rows) {
      s.userId = userId;
      s.accountId = accountId;
    }
    await this.mergeDuplicatesInTx(em, rows);
    return em.findOne(AutoSubscription, {
      where: { userId, resolution },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** Prefer ready/ACTIVE/higher credit/older id. */
  private scoreSub(s: AutoSubscription): number {
    const prep = PREPARE_RANK[s.prepareStatus ?? 'idle'] ?? 0;
    const active = s.status === 'ACTIVE' ? 10 : 0;
    const credit = Number(s.creditedUsd ?? 0);
    return prep * 1_000_000 + active * 100_000 + credit * 100 - s.id * 0.0001;
  }

  private pickCanonicalSubs(subs: AutoSubscription[]): AutoSubscription[] {
    const byAccountRes = new Map<string, AutoSubscription>();
    for (const s of subs) {
      const key = `${s.accountId}|${s.resolution}`;
      const prev = byAccountRes.get(key);
      if (!prev || this.scoreSub(s) > this.scoreSub(prev)) {
        byAccountRes.set(key, s);
      }
    }
    return [...byAccountRes.values()];
  }

  /**
   * Sub rows whose userId ≠ account owner (e.g. admin Start wrote u:admin on
   * a customer account). Reassign when sole row; otherwise delete the orphan.
   */
  private async repairOrphanedSubs(): Promise<number> {
    const orphans: Array<{
      id: number;
      userId: string;
      accountId: number;
      resolution: string;
      ownerId: number;
    }> = await this.repo.query(`
      SELECT s.id, s."userId" as "userId", s."accountId" as "accountId",
             s.resolution, a."userId" as "ownerId"
      FROM auto_subscriptions s
      JOIN accounts a ON a.id = s."accountId"
      WHERE s."userId" <> ('u:' || a."userId"::text)
    `);
    if (orphans.length === 0) return 0;

    let fixed = 0;
    for (const o of orphans) {
      const ownerKey = `u:${o.ownerId}`;
      const ownerRow = await this.repo.findOne({
        where: { userId: ownerKey, resolution: o.resolution },
      });
      const orphan = await this.repo.findOne({ where: { id: o.id } });
      if (!orphan) continue;

      if (!ownerRow) {
        orphan.userId = ownerKey;
        await this.repo.save(orphan);
        this.logger.warn(
          `[AUTO-SUB] Reassigned orphan sub #${orphan.id} → ${ownerKey} (account #${o.accountId})`,
        );
        fixed += 1;
      } else {
        // Owner already has a row — drop the admin/wrong-user duplicate.
        await this.repo.remove(orphan);
        this.logger.warn(
          `[AUTO-SUB] Deleted orphan sub #${o.id} (${o.userId}) on account #${o.accountId}; kept owner #${ownerRow.id}`,
        );
        fixed += 1;
      }
    }
    return fixed;
  }

  private async dedupeAll(): Promise<number> {
    let removed = 0;

    const byUser: Array<{ userId: string; resolution: string }> =
      await this.repo.query(`
        SELECT "userId" as "userId", resolution
        FROM auto_subscriptions
        GROUP BY "userId", resolution
        HAVING COUNT(*) > 1
      `);
    for (const g of byUser) {
      const rows = await this.repo.find({
        where: { userId: g.userId, resolution: g.resolution },
        order: { id: 'ASC' },
      });
      removed += await this.mergeDuplicates(rows);
    }

    const byAccount: Array<{ accountId: number; resolution: string }> =
      await this.repo.query(`
        SELECT "accountId" as "accountId", resolution
        FROM auto_subscriptions
        GROUP BY "accountId", resolution
        HAVING COUNT(*) > 1
      `);
    for (const g of byAccount) {
      const rows = await this.repo.find({
        where: { accountId: Number(g.accountId), resolution: g.resolution },
        order: { id: 'ASC' },
      });
      removed += await this.mergeDuplicates(rows);
    }

    return removed;
  }

  private async mergeDuplicates(rows: AutoSubscription[]): Promise<number> {
    if (rows.length <= 1) return 0;
    return this.repo.manager.transaction(async (em) =>
      this.mergeDuplicatesInTx(em, rows),
    );
  }

  private async mergeDuplicatesInTx(
    em: EntityManager,
    rows: AutoSubscription[],
  ): Promise<number> {
    if (rows.length <= 1) return 0;
    const sorted = [...rows].sort((a, b) => this.scoreSub(b) - this.scoreSub(a));
    const keep = sorted[0];
    const drop = sorted.slice(1);

    for (const d of drop) {
      if (
        (keep.prepareStatus !== 'ready' || !(Number(keep.creditedUsd) > 0)) &&
        d.prepareStatus === 'ready' &&
        Number(d.creditedUsd) > 0
      ) {
        keep.prepareStatus = d.prepareStatus as PrepareStatus;
        keep.prepareStage = d.prepareStage;
        keep.allocateUsd = d.allocateUsd;
        keep.creditedUsd = d.creditedUsd;
        keep.feeUsd = d.feeUsd;
        keep.preparedAt = d.preparedAt;
        keep.prepareDepositTxId = d.prepareDepositTxId ?? keep.prepareDepositTxId;
      }
      if (d.status === 'ACTIVE' && keep.status !== 'ACTIVE') {
        keep.status = 'ACTIVE';
      }
      if (
        d.riskPercent != null &&
        (keep.riskPercent == null || Number(keep.riskPercent) <= 0)
      ) {
        keep.riskPercent = d.riskPercent;
      }
    }

    await em.save(keep);
    await em.remove(drop);
    this.logger.warn(
      `[AUTO-SUB] Merged duplicates for ${keep.userId}@${keep.resolution}m account=#${keep.accountId} — kept #${keep.id}, removed ${drop.map((d) => d.id).join(',')}`,
    );
    return drop.length;
  }
}
