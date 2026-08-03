import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { SpotService, SPOT_RECEIVE_ASSETS } from './spot.service';
import { AccountService } from '../account/account.service';

@ApiTags('spot')
@Controller('spot')
export class SpotController {
  constructor(
    private readonly spot: SpotService,
    private readonly accounts: AccountService,
  ) {}

  @Get('assets')
  @ApiOperation({ summary: 'Supported receive assets for convert' })
  assets() {
    return { pay: ['USDT'], receive: [...SPOT_RECEIVE_ASSETS] };
  }

  @Get('quote')
  @ApiOperation({ summary: 'Spot convert quote (Toobit ticker)' })
  quote(
    @Query('receiveAsset') receiveAsset?: string,
    @Query('payAmount') payAmount?: string,
    @Query('receiveAmount') receiveAmount?: string,
  ) {
    if (!receiveAsset?.trim()) {
      throw new BadRequestException('receiveAsset required');
    }
    return this.spot.quote({
      receiveAsset: receiveAsset.trim(),
      payAmount: payAmount != null ? Number(payAmount) : undefined,
      receiveAmount: receiveAmount != null ? Number(receiveAmount) : undefined,
    });
  }

  @Get('admin/holdings')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: all non-zero spot holdings' })
  adminHoldings() {
    return this.spot.adminListHoldings();
  }

  @Get('admin/trades')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: recent spot buy/sell ledger trades' })
  adminTrades(@Query('limit') limit?: string) {
    return this.spot.adminListTrades(limit ? Number(limit) : 200);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Active account USDT + spot holdings' })
  async me(@Request() req: any) {
    const active = await this.accounts.findUserActiveAccount(req.user.id);
    if (!active) {
      return {
        account: null,
        balanceUsdt: 0,
        holdings: [] as Array<{ asset: string; amount: number }>,
      };
    }
    const holdings = await this.spot.listHoldings(active.id, req.user);
    return {
      account: {
        id: active.id,
        label: active.label,
        type: active.type,
        currency: active.currency,
      },
      balanceUsdt: Number(active.balance),
      holdings,
    };
  }

  @Get('holdings/:accountId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Spot holdings for an account' })
  holdings(
    @Request() req: any,
    @Param('accountId', ParseIntPipe) accountId: number,
  ) {
    return this.spot.listHoldings(accountId, req.user);
  }

  @Post('convert/buy')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Buy crypto with account USDT assets (Toobit spot)',
  })
  buy(
    @Request() req: any,
    @Body()
    body: {
      accountId?: number;
      payAmount?: number | string;
      receiveAsset?: string;
    },
  ) {
    const payAmount = Number(body.payAmount);
    if (!(payAmount > 0)) {
      throw new BadRequestException('payAmount must be > 0');
    }
    if (!body.receiveAsset?.trim()) {
      throw new BadRequestException('receiveAsset required');
    }
    return this.spot.convertBuy(req.user, {
      accountId: body.accountId,
      payAmount,
      receiveAsset: body.receiveAsset.trim(),
    });
  }

  @Post('convert/sell')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Sell spot holding back to USDT assets' })
  sell(
    @Request() req: any,
    @Body()
    body: {
      accountId?: number;
      sellAmount?: number | string;
      sellAsset?: string;
    },
  ) {
    const sellAmount = Number(body.sellAmount);
    if (!(sellAmount > 0)) {
      throw new BadRequestException('sellAmount must be > 0');
    }
    if (!body.sellAsset?.trim()) {
      throw new BadRequestException('sellAsset required');
    }
    return this.spot.convertSell(req.user, {
      accountId: body.accountId,
      sellAmount,
      sellAsset: body.sellAsset.trim(),
    });
  }
}
