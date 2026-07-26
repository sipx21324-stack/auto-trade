import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Request,
  UseGuards,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { AutoSubscriptionService } from './auto-subscription.service';
import { AccountService } from '../account/account.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';

/** Minimum available USDT required to activate Start Auto. */
export const MIN_AUTO_BALANCE_USDT = 100;

@Controller('auto-subscriptions')
export class AutoSubscriptionController {
  private readonly logger = new Logger(AutoSubscriptionController.name);

  constructor(
    private readonly subService: AutoSubscriptionService,
    private readonly accountService: AccountService,
  ) {}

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

    // Real auto-trading (LBank live) is not ready yet.
    if (account.type === 'real') {
      throw new BadRequestException(
        'ترید خودکار حساب واقعی به‌زودی فعال می‌شود. فعلاً از حساب دمو استفاده کنید.',
      );
    }

    const balance = Number(account.balance ?? 0);
    if (balance < MIN_AUTO_BALANCE_USDT) {
      throw new BadRequestException(
        `برای Start Auto حداقل $${MIN_AUTO_BALANCE_USDT} موجودی لازم است. موجودی فعلی: $${balance.toFixed(2)}`,
      );
    }

    const riskPercent = body.riskPercent ?? 1;
    if (!(riskPercent > 0) || riskPercent > 10) {
      throw new BadRequestException('Risk percent must be between 0.1 and 10');
    }

    const leverage = body.leverage ?? 1;
    const amount = body.amount ?? 0;

    // Only subscribe — wait for the NEXT confirmed signal (do NOT join active).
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
  async listAll() {
    return this.subService.findAll();
  }
}
