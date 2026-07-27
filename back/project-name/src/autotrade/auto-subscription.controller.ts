import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  Request,
  UseGuards,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { AutoSubscriptionService } from './auto-subscription.service';
import { RealAutoPrepareService } from './real-auto-prepare.service';
import { AccountService } from '../account/account.service';
import { WalletService } from '../wallet/wallet.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

/** Minimum available USDT required to activate Start Auto (demo only). */
export const MIN_AUTO_BALANCE_USDT = 100;

@Controller('auto-subscriptions')
export class AutoSubscriptionController {
  private readonly logger = new Logger(AutoSubscriptionController.name);

  constructor(
    private readonly subService: AutoSubscriptionService,
    private readonly accountService: AccountService,
    private readonly prepareService: RealAutoPrepareService,
    private readonly walletService: WalletService,
  ) {}

  /**
   * Demo: arm paper auto.
   * Real: starts Toobit prepare pipeline (same as POST prepare-real).
   */
  @Post()
  @UseGuards(JwtAuthGuard)
  async set(
    @Request() req: any,
    @Body()
    body: {
      accountId: number;
      resolution: string;
      amount?: number;
      leverage?: number;
      riskPercent?: number;
    },
  ) {
    const user = req.user;
    this.logger.log(
      `[AUTO-SUB] POST | user=#${user?.id} account=#${body.accountId} res=${body.resolution} risk%=${body.riskPercent}`,
    );
    if (!user) throw new BadRequestException('Authentication required');

    const account = await this.accountService.findOne(body.accountId, user);
    const riskPercent = body.riskPercent ?? 1;

    if (account.type === 'real') {
      const status = await this.prepareService.startPrepare(
        user,
        account.id,
        body.resolution,
        riskPercent,
      );
      return {
        ...status,
        message:
          status.status === 'ready'
            ? 'حساب آماده است. Auto فعال شد.'
            : 'آماده‌سازی حساب شروع شد…',
        waitForNextSignal: true,
        prepare: true,
      };
    }

    const balance = Number(account.balance ?? 0);
    if (balance < MIN_AUTO_BALANCE_USDT) {
      throw new BadRequestException(
        `برای Start Auto حداقل $${MIN_AUTO_BALANCE_USDT} موجودی لازم است. موجودی فعلی: $${balance.toFixed(2)}`,
      );
    }

    if (!(riskPercent > 0) || riskPercent > 10) {
      throw new BadRequestException('Risk percent must be between 0.1 and 10');
    }

    const leverage = body.leverage ?? 1;
    const amount = body.amount ?? 0;

    const sub = await this.subService.setAuto(
      `u:${user.id}`,
      account.id,
      body.resolution,
      amount,
      leverage,
      riskPercent,
    );

    this.logger.log(
      `[AUTO-SUB] Armed #${sub.id} for u:${user.id} — waiting for next ${body.resolution}m signal`,
    );

    return {
      ...sub,
      message:
        'Auto فعال شد. تا سیگنال بعدی صبر کنید؛ ترید بلافاصله باز نمی‌شود.',
      waitForNextSignal: true,
    };
  }

  /** Start real-account HD→Toobit→Futures prepare (phase 1). */
  @Post('prepare-real')
  @UseGuards(JwtAuthGuard)
  async prepareReal(
    @Request() req: any,
    @Body()
    body: { accountId: number; resolution: string; riskPercent?: number },
  ) {
    const user = req.user;
    if (!user) throw new BadRequestException('Authentication required');
    if (!body?.accountId || !body?.resolution) {
      throw new BadRequestException('accountId and resolution are required');
    }
    return this.prepareService.startPrepare(
      user,
      Number(body.accountId),
      String(body.resolution),
      body.riskPercent ?? 1,
    );
  }

  /** Poll prepare pipeline status for owner. */
  @Get('prepare-status')
  @UseGuards(JwtAuthGuard)
  async prepareStatus(
    @Request() req: any,
    @Query('accountId') accountIdRaw: string,
    @Query('resolution') resolution: string,
  ) {
    const user = req.user;
    if (!user) throw new BadRequestException('Authentication required');
    const accountId = Number(accountIdRaw);
    if (!(accountId > 0) || !resolution) {
      throw new BadRequestException('accountId and resolution are required');
    }
    // Ensure caller owns the account
    await this.accountService.findOne(accountId, user);
    return this.prepareService.getStatus(
      `u:${user.id}`,
      accountId,
      resolution,
    );
  }

  /**
   * Admin: Start Auto (or re-arm / update risk%) for any account as the owner.
   * Real → prepare pipeline (or re-arm if already credited).
   * Demo → paper arm with balance check.
   * Declared before :resolution so Nest does not treat "admin" as a param.
   */
  @Post('admin/start')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  async adminStart(
    @Request() req: any,
    @Body()
    body: {
      accountId: number;
      resolution: string;
      riskPercent?: number;
    },
  ) {
    const admin = req.user;
    if (!admin) throw new BadRequestException('Authentication required');
    if (!body?.accountId || !body?.resolution) {
      throw new BadRequestException('accountId and resolution are required');
    }

    const riskPercent = body.riskPercent ?? 1;
    if (!(riskPercent > 0) || riskPercent > 10) {
      throw new BadRequestException('Risk percent must be between 0.1 and 10');
    }

    const account = await this.accountService.findOne(
      Number(body.accountId),
      admin,
    );
    // Always derive owner from account.userId — never the admin JWT subject.
    const ownerId = Number(account.userId);
    if (!(ownerId > 0)) {
      throw new BadRequestException(
        `Account #${account.id} has no owner user`,
      );
    }
    const owner = account.user;
    if (!owner || Number(owner.id) !== ownerId) {
      throw new BadRequestException(
        `Account #${account.id} owner user #${ownerId} not loaded`,
      );
    }

    this.logger.log(
      `[AUTO-SUB] ADMIN START | admin=#${admin.id} owner=#${owner.id} account=#${account.id} res=${body.resolution} risk%=${riskPercent}`,
    );

    if (account.type === 'real') {
      const status = await this.prepareService.startPrepare(
        owner,
        account.id,
        String(body.resolution),
        riskPercent,
      );
      return {
        ...status,
        accountId: account.id,
        resolution: String(body.resolution),
        message:
          status.status === 'ready'
            ? 'Auto فعال شد (ready).'
            : status.status === 'preparing'
              ? 'آماده‌سازی حساب شروع شد…'
              : status.error || 'Start Auto',
      };
    }

    const balance = Number(account.balance ?? 0);
    if (balance < MIN_AUTO_BALANCE_USDT) {
      throw new BadRequestException(
        `برای Start Auto حداقل $${MIN_AUTO_BALANCE_USDT} موجودی لازم است. موجودی فعلی: $${balance.toFixed(2)}`,
      );
    }

    const sub = await this.subService.setAuto(
      `u:${owner.id}`,
      account.id,
      String(body.resolution),
      0,
      1,
      riskPercent,
    );
    return {
      ...sub,
      autoActive: true,
      status: 'ready',
      message: 'Demo Auto فعال شد.',
    };
  }

  /**
   * Admin: Pause Start Auto for a subscription (by id, or accountId+resolution).
   */
  @Post('admin/stop')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  async adminStop(
    @Request() req: any,
    @Body()
    body: {
      subscriptionId?: number;
      accountId?: number;
      resolution?: string;
    },
  ) {
    const admin = req.user;
    if (!admin) throw new BadRequestException('Authentication required');

    let userId: string;
    let resolution: string;
    let accountId: number;

    if (body?.subscriptionId != null && Number(body.subscriptionId) > 0) {
      const sub = await this.subService.findById(Number(body.subscriptionId));
      if (!sub) {
        throw new BadRequestException(
          `Subscription #${body.subscriptionId} not found`,
        );
      }
      userId = sub.userId;
      resolution = sub.resolution;
      accountId = sub.accountId;
    } else if (body?.accountId && body?.resolution) {
      const account = await this.accountService.findOne(
        Number(body.accountId),
        admin,
      );
      const ownerId = account.user?.id ?? account.userId;
      userId = `u:${ownerId}`;
      resolution = String(body.resolution);
      accountId = account.id;
    } else {
      throw new BadRequestException(
        'subscriptionId or (accountId + resolution) required',
      );
    }

    this.logger.log(
      `[AUTO-SUB] ADMIN STOP | admin=#${admin.id} user=${userId} account=#${accountId} res=${resolution}`,
    );

    await this.subService.stopAuto(userId, resolution);
    return { ok: true, accountId, resolution, userId };
  }

  @Delete(':resolution')
  @UseGuards(JwtAuthGuard)
  async stop(@Request() req: any, @Param('resolution') resolution: string) {
    await this.subService.stopAuto(`u:${req.user.id}`, resolution);
    return { ok: true };
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard)
  async mine(@Request() req: any) {
    return this.subService.findByUser(`u:${req.user.id}`);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  async listAll(@Query('accountType') accountType?: string) {
    const type =
      accountType === 'real' || accountType === 'demo' || accountType === 'all'
        ? accountType
        : 'all';
    const rows = await this.subService.findAdminReport(type);
    const accountIds = [
      ...new Set(
        rows
          .map((r) => Number(r.accountId))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];
    let onChain = new Map<number, number>();
    try {
      onChain = await this.walletService.getOnChainUsdtSumByAccountIds(
        accountIds,
      );
    } catch (err) {
      this.logger.warn(
        `[AUTO-SUB] on-chain wallet enrich failed: ${(err as Error).message}`,
      );
    }
    return rows.map((r) => ({
      ...r,
      walletOnChainUsdt: onChain.get(Number(r.accountId)) ?? null,
    }));
  }
}
