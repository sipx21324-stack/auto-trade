import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'crypto';
import { AccountService } from '../account/account.service';
import { User } from '../user/user.entity';
import { WalletService } from '../wallet/wallet.service';
import { ToobitService } from '../toobit/toobit.service';
import { ExchangeOpsService } from '../wallet/exchange-ops.service';
import { RedisService } from '../redis/redis.service';
import { AutoSubscriptionService } from './auto-subscription.service';
import {
  AutoSubscription,
} from './auto-subscription.entity';

const SOURCE = 'user_prepare_real_auto';
const NETWORK = 'bep20' as const;
/** Max wait for Toobit spot credit after on-chain deposit. */
const SPOT_POLL_TIMEOUT_MS = 180_000;
/** Max wait for futures available delta after spot→fut transfer. */
const FUT_POLL_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 5_000;

/** Shared Toobit master — only one prepare may touch spot/fut at a time. */
const TOOBIT_PREPARE_LOCK = 'autotrade:lock:toobit_prepare';
const LOCK_TTL_SEC = 300;
/** How long a job may wait in line for the global lock. */
const LOCK_WAIT_MS = 15 * 60_000;
/** Absolute max age for a preparing row before sweeper marks failed. */
const PREPARE_MAX_AGE_MS = 20 * 60_000;

export type PrepareStatusDto = {
  status: string;
  allocateUsd: number | null;
  creditedUsd: number | null;
  feeUsd: number | null;
  error: string | null;
  autoActive: boolean;
  preparedAt: Date | null;
  riskPercent: number | null;
  stage?: string | null;
  queuePosition?: number | null;
};

@Injectable()
export class RealAutoPrepareService {
  private readonly logger = new Logger(RealAutoPrepareService.name);

  /** In-flight on this process (after lock acquired). */
  private readonly running = new Set<number>();
  /** Waiting on the local serial chain. */
  private readonly queued = new Set<number>();
  /** Local FIFO so one Nest process never overlaps Toobit ops. */
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly subs: AutoSubscriptionService,
    private readonly accounts: AccountService,
    private readonly wallet: WalletService,
    private readonly toobit: ToobitService,
    private readonly exchangeOps: ExchangeOpsService,
    private readonly redis: RedisService,
  ) {}

  computeAllocateUsd(balance: number, riskPercent: number): number {
    const riskUsd = balance * (riskPercent / 100);
    return Math.min(balance, Number((riskUsd * 10).toFixed(6)));
  }

  toDto(sub: AutoSubscription | null): PrepareStatusDto {
    if (!sub) {
      return {
        status: 'idle',
        allocateUsd: null,
        creditedUsd: null,
        feeUsd: null,
        error: null,
        autoActive: false,
        preparedAt: null,
        riskPercent: null,
        stage: null,
        queuePosition: null,
      };
    }
    return {
      status: sub.prepareStatus ?? 'idle',
      allocateUsd: sub.allocateUsd != null ? Number(sub.allocateUsd) : null,
      creditedUsd: sub.creditedUsd != null ? Number(sub.creditedUsd) : null,
      feeUsd: sub.feeUsd != null ? Number(sub.feeUsd) : null,
      error: sub.prepareError ?? null,
      autoActive: sub.status === 'ACTIVE',
      preparedAt: sub.preparedAt ?? null,
      riskPercent: sub.riskPercent != null ? Number(sub.riskPercent) : null,
      stage: sub.prepareStage ?? null,
      queuePosition: this.queued.has(sub.id) ? 1 : this.running.has(sub.id) ? 0 : null,
    };
  }

  async getStatus(
    userId: string,
    accountId: number,
    resolution: string,
  ): Promise<PrepareStatusDto> {
    const sub = await this.subs.findByAccountResolution(
      accountId,
      resolution,
      userId,
    );
    if (!sub || sub.accountId !== accountId) {
      return this.toDto(null);
    }
    return this.toDto(sub);
  }

  /**
   * Starts HD→Toobit→Futures prepare for a real account.
   * Work is enqueued on a process-local serial chain + Redis global lock
   * so concurrent users cannot race the shared Toobit master balances.
   *
   * IMPORTANT: once prepareStatus=ready, never wipe / re-prepare / pause.
   * Start Auto must stay armed across signal exits until the user stops it.
   */
  async startPrepare(
    user: User,
    accountId: number,
    resolution: string,
    riskPercent: number,
  ): Promise<PrepareStatusDto> {
    if (!(riskPercent > 0) || riskPercent > 10) {
      throw new BadRequestException('Risk percent must be between 0.1 and 10');
    }

    const account = await this.accounts.findOne(accountId, user);
    if (account.type !== 'real') {
      throw new BadRequestException('prepare-real is only for real accounts');
    }

    const userId = `u:${user.id}`;
    const existing = await this.subs.findByAccountResolution(
      accountId,
      resolution,
      userId,
    );

    // Already prepared for this account — just arm Active (no second transfer).
    // Do this BEFORE balance checks: during an open trade ledger available may
    // be ~0 while margin is frozen, and re-arm must still keep Start Auto ON.
    if (existing && existing.accountId === accountId && existing.prepareStatus === 'ready') {
      existing.riskPercent = riskPercent;
      existing.status = 'ACTIVE';
      existing.prepareError = null;
      await this.subs.saveSub(existing);
      this.logger.log(
        `[PREPARE] Re-armed ready sub #${existing.id} account=#${accountId} (Start Auto stays ON)`,
      );
      return this.toDto(existing);
    }

    // Mid-flight: keep checkpoints, just ensure queued.
    if (
      existing &&
      existing.prepareStatus === 'preparing' &&
      existing.accountId === accountId
    ) {
      this.enqueue(existing.id);
      return this.toDto(existing);
    }

    const balance = Number(account.balance ?? 0);
    const allocateUsd = this.computeAllocateUsd(balance, riskPercent);
    if (!(allocateUsd > 0)) {
      throw new BadRequestException(
        'Insufficient balance to allocate (need balance × risk% × 10 > 0)',
      );
    }
    if (balance + 1e-8 < allocateUsd) {
      throw new BadRequestException(
        `Balance $${balance.toFixed(2)} is below allocate $${allocateUsd.toFixed(2)}`,
      );
    }

    const sub = await this.subs.upsertPreparing(
      userId,
      accountId,
      resolution,
      riskPercent,
      allocateUsd,
    );

    this.enqueue(sub.id);
    return this.toDto(sub);
  }

  /**
   * Recover orphaned `preparing` rows after restart / crashed workers.
   * Safe to resume because stages prevent duplicate HD deposits.
   */
  @Cron('*/15 * * * * *')
  async sweepPreparing(): Promise<void> {
    let rows: AutoSubscription[];
    try {
      rows = await this.subs.findPreparing(30);
    } catch (err) {
      this.logger.warn(`[PREPARE] Sweeper list failed: ${String(err)}`);
      return;
    }
    if (rows.length === 0) return;

    const now = Date.now();
    for (const row of rows) {
      const age = now - new Date(row.updatedAt).getTime();
      // Soft age from updatedAt — also check created/prepared path via stage age
      if (age > PREPARE_MAX_AGE_MS && row.prepareStage === 'queued') {
        // Never left the queue — fail loudly
        row.prepareStatus = 'failed';
        row.prepareError =
          'Prepare timed out while waiting in queue (try Start Auto again)';
        row.status = 'PAUSED';
        try {
          await this.subs.saveSub(row);
        } catch {
          /* ignore */
        }
        continue;
      }
      if (age > PREPARE_MAX_AGE_MS + SPOT_POLL_TIMEOUT_MS) {
        row.prepareStatus = 'failed';
        row.prepareError =
          row.prepareError ??
          `Prepare timed out at stage=${row.prepareStage ?? 'unknown'}`;
        row.status = 'PAUSED';
        try {
          await this.subs.saveSub(row);
        } catch {
          /* ignore */
        }
        continue;
      }

      if (!this.running.has(row.id) && !this.queued.has(row.id)) {
        this.logger.log(
          `[PREPARE] Sweeper enqueue sub=#${row.id} stage=${row.prepareStage}`,
        );
        this.enqueue(row.id);
      }
    }
  }

  /** Serial local queue (concurrency 1) + Redis lock inside each job. */
  private enqueue(subId: number): void {
    if (this.running.has(subId) || this.queued.has(subId)) return;
    this.queued.add(subId);
    this.logger.log(`[PREPARE] Enqueued sub=#${subId} (local serial queue)`);

    this.chain = this.chain
      .then(async () => {
        this.queued.delete(subId);
        await this.runPipeline(subId);
      })
      .catch((err) => {
        this.queued.delete(subId);
        this.logger.error(
          `[PREPARE] Queue chain error sub=#${subId}: ${String(err)}`,
        );
      });
  }

  private async runPipeline(subId: number): Promise<void> {
    if (this.running.has(subId)) return;
    this.running.add(subId);

    const lockToken = randomUUID();
    let lockHeld = false;
    let renewTimer: ReturnType<typeof setInterval> | null = null;

    try {
      let sub = await this.subs.findById(subId);
      if (!sub || sub.prepareStatus !== 'preparing') {
        return;
      }

      this.logger.log(
        `[PREPARE] Waiting for Toobit global lock sub=#${subId} stage=${sub.prepareStage}`,
      );
      lockHeld = await this.acquireGlobalLock(lockToken);
      if (!lockHeld) {
        throw new Error(
          'Timed out waiting for Toobit prepare lock (another user prepare in progress)',
        );
      }

      renewTimer = setInterval(() => {
        void this.redis
          .renewLock(TOOBIT_PREPARE_LOCK, lockToken, LOCK_TTL_SEC)
          .then((ok) => {
            if (!ok) {
              this.logger.warn(
                `[PREPARE] Lost global lock while running sub=#${subId}`,
              );
            }
          })
          .catch(() => undefined);
      }, 60_000);

      // Re-read after lock — another instance may have finished/failed it.
      sub = await this.subs.findById(subId);
      if (!sub || sub.prepareStatus !== 'preparing') {
        return;
      }

      const allocateUsd = Number(sub.allocateUsd);
      const accountId = sub.accountId;
      this.logger.log(
        `[PREPARE] Locked run sub=#${subId} account=#${accountId} allocate=$${allocateUsd} stage=${sub.prepareStage}`,
      );

      // ── Stage: queued → send HD deposit (exactly once) ──────────────
      if (!sub.prepareStage || sub.prepareStage === 'queued') {
        const spotBefore = await this.toobit.getSpotUsdt();
        // Persist intent BEFORE broadcast so a crash never double-sends.
        sub.prepareSpotBefore = spotBefore.usable;
        sub.prepareStage = 'awaiting_deposit';
        await this.subs.saveSub(sub);

        const sent = await this.wallet.transferToToobit({
          accountId,
          network: NETWORK,
          amount: allocateUsd,
          meta: { source: SOURCE, autoSubId: subId },
        });
        const txId = String((sent as { txId?: string }).txId ?? '');
        sub = (await this.subs.findById(subId))!;
        sub.prepareDepositTxId = txId || sub.prepareDepositTxId;
        sub.prepareStage = 'awaiting_deposit';
        await this.subs.saveSub(sub);
        this.logger.log(
          `[PREPARE] HD→Toobit submitted sub=#${subId} tx=${txId} amount=${allocateUsd}`,
        );
      }

      // ── Stage: awaiting_deposit → poll spot (never re-transfer) ──────
      sub = (await this.subs.findById(subId))!;
      if (sub.prepareStage === 'awaiting_deposit') {
        const spotUsableBefore = Number(sub.prepareSpotBefore ?? 0);
        const early = await this.toobit.getSpotUsdt();
        const earlyDelta = early.usable - spotUsableBefore;
        if (earlyDelta + 1e-8 < allocateUsd * 0.95) {
          if (!sub.prepareDepositTxId) {
            this.logger.warn(
              `[PREPARE] sub=#${subId} awaiting_deposit without txId — polling only (no re-send)`,
            );
          }
          const spotCredited = await this.pollSpotCredit(
            spotUsableBefore,
            allocateUsd,
          );
          if (!spotCredited.ok) {
            throw new Error(
              `Toobit spot credit timeout after deposit (expected ~$${allocateUsd}, spot Δ=${spotCredited.delta.toFixed(4)})`,
            );
          }
        }
        sub = (await this.subs.findById(subId))!;
        sub.prepareStage = 'spot_ok';
        await this.subs.saveSub(sub);
      }

      // ── Stage: spot_ok → spot→futures (exactly once per prepare) ────
      sub = (await this.subs.findById(subId))!;
      if (sub.prepareStage === 'spot_ok') {
        const futBefore = await this.toobit.getFuturesUsdt();
        const spotNow = await this.toobit.getSpotUsdt();
        const amountToFut = Math.min(allocateUsd, spotNow.usable);
        if (!(amountToFut > 0)) {
          throw new Error('Toobit spot USDT is 0 after deposit credit');
        }

        // Persist before API call so resume never double-transfers.
        sub.prepareFutBefore = futBefore.available;
        sub.prepareAmountToFut = amountToFut;
        sub.prepareStage = 'fut_submitted';
        await this.subs.saveSub(sub);

        const transferResult = await this.toobit.transferSpotFutures({
          direction: 'spot_to_futures',
          amount: amountToFut,
        });

        const account = await this.accounts.findById(accountId);
        await this.exchangeOps.record({
          venue: 'toobit',
          op: 'spot_futures',
          accountId,
          userId: account.userId,
          amount: amountToFut,
          status: 'submitted',
          meta: {
            direction: 'spot_to_futures',
            source: SOURCE,
            autoSubId: subId,
            raw: transferResult,
          },
        });
      }

      // ── Stage: fut_submitted → poll futures delta + finalize ─────────
      sub = (await this.subs.findById(subId))!;
      if (sub.prepareStage === 'fut_submitted') {
        const futAvailBefore = Number(sub.prepareFutBefore ?? 0);
        const amountToFut = Number(sub.prepareAmountToFut ?? allocateUsd);

        // Crash window: transfer may already have landed.
        const earlyFut = await this.toobit.getFuturesUsdt();
        let creditedDelta = earlyFut.available - futAvailBefore;
        if (creditedDelta + 1e-8 < amountToFut * 0.9) {
          const futCredited = await this.pollFuturesDelta(
            futAvailBefore,
            amountToFut,
          );
          creditedDelta = futCredited.delta;
        }

        const creditedUsd = Number(creditedDelta.toFixed(6));
        const feeUsd = Number(
          Math.max(0, allocateUsd - creditedUsd).toFixed(6),
        );

        sub = (await this.subs.findById(subId))!;
        sub.prepareStatus = 'ready';
        sub.prepareStage = 'done';
        sub.creditedUsd = creditedUsd;
        sub.feeUsd = feeUsd;
        sub.prepareError = null;
        sub.preparedAt = new Date();
        sub.status = 'ACTIVE';
        await this.subs.saveSub(sub);

        this.logger.log(
          `[PREPARE] READY sub=#${subId} allocate=${allocateUsd} credited=${creditedUsd} fee=${feeUsd}`,
        );
      }
    } catch (err) {
      const message =
        err instanceof BadRequestException
          ? String((err as any).message ?? err)
          : err instanceof Error
            ? err.message
            : String(err);
      this.logger.error(`[PREPARE] FAILED sub=#${subId}: ${message}`);
      try {
        const sub = await this.subs.findById(subId);
        if (sub && sub.prepareStatus === 'preparing') {
          sub.prepareStatus = 'failed';
          sub.prepareError = message.slice(0, 2000);
          sub.status = 'PAUSED';
          await this.subs.saveSub(sub);
        }
      } catch (saveErr) {
        this.logger.error(
          `[PREPARE] Could not persist failure: ${String(saveErr)}`,
        );
      }
    } finally {
      if (renewTimer) clearInterval(renewTimer);
      if (lockHeld) {
        try {
          await this.redis.releaseLock(TOOBIT_PREPARE_LOCK, lockToken);
        } catch {
          /* ignore */
        }
      }
      this.running.delete(subId);
    }
  }

  private async acquireGlobalLock(token: string): Promise<boolean> {
    const deadline = Date.now() + LOCK_WAIT_MS;
    while (Date.now() < deadline) {
      const ok = await this.redis.setNx(
        TOOBIT_PREPARE_LOCK,
        token,
        LOCK_TTL_SEC,
      );
      if (ok) return true;
      await this.sleep(1_000);
    }
    return false;
  }

  private async pollSpotCredit(
    spotUsableBefore: number,
    allocateUsd: number,
  ): Promise<{ ok: boolean; delta: number }> {
    const deadline = Date.now() + SPOT_POLL_TIMEOUT_MS;
    let delay = POLL_INTERVAL_MS;
    let lastDelta = 0;
    const threshold = allocateUsd * 0.95;

    while (Date.now() < deadline) {
      await this.sleep(delay);
      const spot = await this.toobit.getSpotUsdt();
      lastDelta = spot.usable - spotUsableBefore;
      this.logger.debug(
        `[PREPARE] Spot poll Δ=${lastDelta.toFixed(4)} need≥${threshold.toFixed(4)}`,
      );
      if (lastDelta + 1e-8 >= threshold) {
        return { ok: true, delta: lastDelta };
      }
      delay = Math.min(delay + 2_000, 15_000);
    }
    return { ok: false, delta: lastDelta };
  }

  private async pollFuturesDelta(
    futAvailBefore: number,
    expected: number,
  ): Promise<{ delta: number }> {
    const deadline = Date.now() + FUT_POLL_TIMEOUT_MS;
    let delay = 2_000;
    let lastDelta = 0;
    const threshold = expected * 0.9;

    // Immediate check (internal transfer is often instant)
    {
      const fut = await this.toobit.getFuturesUsdt();
      lastDelta = fut.available - futAvailBefore;
      if (lastDelta + 1e-8 >= threshold) {
        return { delta: lastDelta };
      }
    }

    while (Date.now() < deadline) {
      await this.sleep(delay);
      const fut = await this.toobit.getFuturesUsdt();
      lastDelta = fut.available - futAvailBefore;
      this.logger.debug(
        `[PREPARE] Fut poll Δ=${lastDelta.toFixed(4)} need≥${threshold.toFixed(4)}`,
      );
      if (lastDelta + 1e-8 >= threshold) {
        return { delta: lastDelta };
      }
      if (
        lastDelta > 0 &&
        Date.now() > deadline - FUT_POLL_TIMEOUT_MS + 10_000
      ) {
        return { delta: lastDelta };
      }
      delay = Math.min(delay + 1_000, 8_000);
    }

    const fut = await this.toobit.getFuturesUsdt();
    lastDelta = Math.max(0, fut.available - futAvailBefore);
    if (!(lastDelta > 0)) {
      throw new Error(
        `Futures credit not detected after spot→fut (expected ~$${expected})`,
      );
    }
    return { delta: lastDelta };
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
