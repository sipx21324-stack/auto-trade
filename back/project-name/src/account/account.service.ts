import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Account, AccountType } from './account.entity';
import { CreateAccountDto } from './dto/create-account.dto';
import { UpdateAccountDto } from './dto/update-account.dto';
import { User } from '../user/user.entity';
import { UserService } from '../user/user.service';
import { LedgerService } from './ledger.service';

export type BalanceLedgerOpts = {
  refTable?: string | null;
  refId?: number | null;
  externalTxId?: string | null;
  meta?: Record<string, unknown> | null;
  /**
   * System/auto path after real prepare is ready — ledger freeze must not
   * re-block on KYC (prepare already moved funds to Toobit).
   */
  skipRealTradingGate?: boolean;
};

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    @InjectRepository(Account)
    private readonly repo: Repository<Account>,
    private readonly users: UserService,
    private readonly ledger: LedgerService,
  ) {}

  /**
   * Resolves the effective owner of an account: admins may pass `userId`
   * to create accounts for other users, everyone else is locked to themselves.
   */
  private resolveOwnerId(
    requester: User,
    requestedUserId?: number,
  ): number {
    const isAdmin = ['super_admin', 'admin'].includes(
      requester.role?.slug ?? '',
    );
    if (requestedUserId != null && isAdmin) {
      if (requestedUserId === requester.id) return requester.id;
      return requestedUserId;
    }
    return requester.id;
  }

  async create(
    dto: CreateAccountDto,
    requester: User,
  ): Promise<Account> {
    const ownerId = this.resolveOwnerId(requester, dto.userId);
    if (ownerId !== requester.id) {
      const owner = await this.users.findOne(ownerId);
      if (!owner) throw new NotFoundException(`User #${ownerId} not found`);
    }

    // One demo and one real account per user (admins included).
    const type = (dto.type ?? 'demo') as AccountType;
    const existingSameType = await this.repo.findOne({
      where: { userId: ownerId, type },
    });
    if (existingSameType) {
      throw new ConflictException(
        type === 'demo'
          ? 'شما قبلاً یک حساب دمو دارید. از همان حساب استفاده کنید.'
          : 'شما قبلاً یک حساب واقعی دارید. از همان حساب استفاده کنید.',
      );
    }

    if (type === 'real') {
      await this.assertRealTradingAllowed(ownerId, requester);
    }

    const account = this.repo.create({
      label: dto.label,
      type,
      balance: dto.balance ?? 0,
      currency: dto.currency ?? 'USDT',
      isActive: false,
      userId: ownerId,
    });

    // First account for a user becomes the active one automatically.
    const existing = await this.repo.count({ where: { userId: ownerId } });
    if (existing === 0) account.isActive = true;

    return this.repo.save(account);
  }

  /**
   * Dashboard / site: always the caller's own accounts.
   * Admins manage everyone via GET /accounts/admin/all — not here.
   */
  async findAll(requester: User): Promise<Account[]> {
    return this.repo.find({
      where: { userId: requester.id },
      order: { createdAt: 'DESC' },
    });
  }

  /** Admin panel: every account across all users. */
  async findAllAdmin(): Promise<Account[]> {
    return this.repo.find({ order: { createdAt: 'DESC' } });
  }

  async findAllByUser(userId: number): Promise<Account[]> {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });
  }

  /** Returns the user's active (isSelected) account, or null when none exist. */
  async findUserActiveAccount(userId: number): Promise<Account | null> {
    return this.repo.findOne({
      where: { userId, isActive: true },
    });
  }

  /** All real accounts across every user (system context, no ownership guard). */
  async findAllReal(): Promise<Account[]> {
    return this.repo.find({
      where: { type: 'real' },
      order: { createdAt: 'DESC' },
    });
  }

  /** Persists an account entity (system context, no ownership guard). */
  async save(account: Account): Promise<Account> {
    return this.repo.save(account);
  }

  private async findOwned(id: number, requester: User): Promise<Account> {
    const account = await this.repo.findOne({ where: { id } });
    if (!account) throw new NotFoundException(`Account #${id} not found`);

    const isAdmin = ['super_admin', 'admin'].includes(
      requester.role?.slug ?? '',
    );
    const match = account.userId === requester.id;
    this.logger.log(`[FIND-OWNED] accountId=${id} | account.userId=${account.userId} (${typeof account.userId}) | requester.id=${requester.id} (${typeof requester.id}) | match=${match} | isAdmin=${isAdmin} | account.type=${account.type} | account.label=${account.label}`);

    if (!isAdmin && !match) {
      this.logger.warn(`[FIND-OWNED] OWNERSHIP MISMATCH → throwing ForbiddenException`);
      throw new ForbiddenException('You do not own this account');
    }
    return account;
  }

  async findOne(id: number, requester: User): Promise<Account> {
    return this.findOwned(id, requester);
  }

  /**
   * Real accounts require KYC approved + Google Authenticator enabled.
   * Admins bypass when managing other users.
   */
  async assertRealTradingAllowed(
    ownerId: number,
    requester?: User,
  ): Promise<void> {
    const isAdmin = ['super_admin', 'admin'].includes(
      requester?.role?.slug ?? '',
    );
    if (isAdmin && requester && requester.id !== ownerId) return;

    const owner = await this.users.findOne(ownerId);
    if (!owner) throw new NotFoundException(`User #${ownerId} not found`);
    if (owner.kycStatus !== 'approved') {
      throw new ForbiddenException(
        'Real accounts require KYC approval. Complete KYC in your profile.',
      );
    }
    if (!owner.totpEnabled) {
      throw new ForbiddenException(
        'Real accounts require Google Authenticator. Enable 2FA in your profile.',
      );
    }
  }

  /** Loads an account without any ownership check (system context). */
  async findById(id: number): Promise<Account> {
    const account = await this.repo.findOne({ where: { id } });
    if (!account) throw new NotFoundException(`Account #${id} not found`);
    return account;
  }

  /** Adjusts an account balance without an ownership check (system context). */
  async addBalance(id: number, delta: number): Promise<void> {
    const account = await this.findById(id);
    account.balance = Number(account.balance) + delta;
    if (account.balance < 0) account.balance = 0;
    await this.repo.save(account);
  }

  /**
   * Freezes `amount` from the available balance for an active bet.
   * Returns false if insufficient balance.
   */
  async freezeBalance(
    id: number,
    amount: number,
    opts?: BalanceLedgerOpts,
  ): Promise<boolean> {
    if (!(amount > 0)) return false;
    const account = await this.findById(id);
    if (account.type === 'real' && !opts?.skipRealTradingGate) {
      await this.assertRealTradingAllowed(account.userId);
    }
    const available = Number(account.balance);
    if (available < amount) return false;
    account.balance = available - amount;
    account.frozenBalance = Number(account.frozenBalance) + amount;
    await this.repo.save(account);
    try {
      await this.ledger.post({
        type: 'bet_freeze',
        direction: 'debit',
        amount,
        accountId: account.id,
        userId: account.userId,
        currency: account.currency ?? 'USDT',
        balanceAfter: Number(account.balance),
        refTable: opts?.refTable ?? null,
        refId: opts?.refId ?? null,
        externalTxId: opts?.externalTxId ?? null,
        meta: opts?.meta ?? null,
      });
    } catch (err) {
      this.logger.warn(`ledger bet_freeze failed: ${String(err)}`);
    }
    return true;
  }

  /** Unfreezes the given amount (e.g. on bet cancellation). */
  async unfreezeBalance(
    id: number,
    amount: number,
    opts?: BalanceLedgerOpts,
  ): Promise<void> {
    const account = await this.findById(id);
    const frozen = Number(account.frozenBalance);
    const unfreeze = Math.min(amount, frozen);
    account.frozenBalance = frozen - unfreeze;
    account.balance = Number(account.balance) + unfreeze;
    await this.repo.save(account);
    if (unfreeze > 0) {
      try {
        await this.ledger.post({
          type: 'bet_unfreeze',
          direction: 'credit',
          amount: unfreeze,
          accountId: account.id,
          userId: account.userId,
          currency: account.currency ?? 'USDT',
          balanceAfter: Number(account.balance),
          refTable: opts?.refTable ?? null,
          refId: opts?.refId ?? null,
          externalTxId: opts?.externalTxId ?? null,
          meta: opts?.meta ?? null,
        });
      } catch (err) {
        this.logger.warn(`ledger bet_unfreeze failed: ${String(err)}`);
      }
    }
  }

  /**
   * Payout after bet resolves. The frozen amount is unfrozen, and the
   * win/loss delta is applied to the available balance.
   * Returns realizedPnlUsd (= frozen * pnlPct/100) for callers to store on Bet.
   */
  async resolvePayout(
    id: number,
    frozenAmount: number,
    pnlPct: number,
    opts?: BalanceLedgerOpts,
  ): Promise<{ payout: number; realizedPnlUsd: number }> {
    const account = await this.findById(id);
    const frozen = Number(account.frozenBalance);
    const unfreeze = Math.min(frozenAmount, frozen);
    account.frozenBalance = frozen - unfreeze;

    // Return the frozen amount + P&L% of the frozen amount as payout
    const realizedPnlUsd = unfreeze * (pnlPct / 100);
    const payout = unfreeze * (1 + pnlPct / 100);
    const credited = Math.max(0, payout);
    account.balance = Number(account.balance) + credited;
    await this.repo.save(account);

    if (credited > 0 || realizedPnlUsd !== 0) {
      try {
        await this.ledger.post({
          type: 'bet_payout',
          direction: 'credit',
          amount: credited > 0 ? credited : Math.abs(realizedPnlUsd) || 0.000001,
          accountId: account.id,
          userId: account.userId,
          currency: account.currency ?? 'USDT',
          balanceAfter: Number(account.balance),
          refTable: opts?.refTable ?? null,
          refId: opts?.refId ?? null,
          externalTxId: opts?.externalTxId ?? null,
          meta: {
            ...(opts?.meta ?? {}),
            pnlPct,
            realizedPnlUsd,
            frozenAmount: unfreeze,
            payout: credited,
          },
        });
      } catch (err) {
        this.logger.warn(`ledger bet_payout failed: ${String(err)}`);
      }
    }

    return { payout: credited, realizedPnlUsd };
  }

  async update(
    id: number,
    dto: UpdateAccountDto,
    requester: User,
  ): Promise<Account> {
    const account = await this.findOwned(id, requester);

    if (dto.isActive === true) {
      await this.repo.update(
        { userId: account.userId },
        { isActive: false },
      );
      account.isActive = true;
    } else if (dto.isActive === false) {
      account.isActive = false;
    }

    // Only apply fields explicitly sent — never clobber balance on isActive switch.
    if (dto.label !== undefined) account.label = dto.label;
    if (dto.type !== undefined) account.type = dto.type;
    if (dto.currency !== undefined) account.currency = dto.currency;
    if (dto.balance !== undefined && dto.balance !== null) {
      account.balance = dto.balance;
    }

    return this.repo.save(account);
  }

  async remove(id: number, requester: User): Promise<{ deleted: true }> {
    const account = await this.findOwned(id, requester);
    await this.repo.remove(account);

    // Promote another account to active if the removed one was active.
    if (account.isActive) {
      const next = await this.repo.findOne({
        where: { userId: account.userId },
      });
      if (next) {
        next.isActive = true;
        await this.repo.save(next);
      }
    }

    return { deleted: true };
  }

  /**
   * Updates an account balance. Re-checks ownership via `findOwned` so it
   * is safe to call from the transaction service on behalf of a requester.
   */
  async applyBalance(
    id: number,
    newBalance: number,
    requester: User,
  ): Promise<void> {
    const account = await this.findOwned(id, requester);
    account.balance = newBalance < 0 ? 0 : newBalance;
    await this.repo.save(account);
  }
}
