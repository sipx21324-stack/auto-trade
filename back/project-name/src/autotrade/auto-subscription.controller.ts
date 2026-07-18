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

@Controller('auto-subscriptions')
export class AutoSubscriptionController {
  private readonly logger = new Logger(AutoSubscriptionController.name);

  constructor(
    private readonly subService: AutoSubscriptionService,
    private readonly accountService: AccountService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async set(@Request() req: any, @Body() body: {
    accountId: number;
    resolution: string;
    amount: number;
    leverage?: number;
  }) {
    const user = req.user;
    this.logger.log(`[AUTO-SUB] POST /auto-subscriptions | user.id=${user?.id} (${typeof user?.id}) | user.email=${user?.email} | user.role=${user?.role?.slug} | body.accountId=${body.accountId} (${typeof body.accountId}) | body.resolution=${body.resolution} | body.amount=${body.amount}`);
    if (!user) throw new BadRequestException('Authentication required');

    // findOne already validates ownership via findOwned (admin bypass included)
    const account = await this.accountService.findOne(body.accountId, user);
    this.logger.log(`[AUTO-SUB] Account found: account.id=${account.id} | account.userId=${account.userId} (${typeof account.userId}) | user.id=${user.id} (${typeof user.id})`);

    return this.subService.setAuto(
      `u:${user.id}`,
      account.id,
      body.resolution,
      body.amount,
      body.leverage ?? 1,
    );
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
  @Roles('admin')
  async listAll() {
    return this.subService.findAll();
  }
}