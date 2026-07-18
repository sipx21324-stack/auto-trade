import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { WalletService } from './wallet.service';
import { AccountService } from '../account/account.service';
import { DepositAddress } from './wallet.entity';

@ApiTags('wallet')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly accounts: AccountService,
  ) {}

  /** Returns the TRON deposit address for one of the caller's real accounts. */
  @Get('accounts/:id/address')
  @ApiOperation({ summary: 'Get (or assign) the USDT-TRC20 deposit address' })
  async address(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<DepositAddress> {
    const user = req.user;
    const isAdmin = user?.role?.slug === 'admin';
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    return this.wallet.getOrAssignAddress(id);
  }

  /** Returns deposit address + live on-chain balance for one of the caller's accounts. */
  @Get('accounts/:id/deposit-status')
  @ApiOperation({ summary: 'Get TRC20 address and live on-chain balance' })
  async depositStatus(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const user = req.user;
    const isAdmin = user?.role?.slug === 'admin';
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    return this.wallet.getAccountDepositStatus(id);
  }

  /** Admin-only: HD wallet overview + recent deposits. */
  @Get('admin/state')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: 'HD wallet state (admin)' })
  state() {
    return this.wallet.getState();
  }

  /**
   * Admin-only: all real accounts with their TRON deposit address and the
   * on-chain USDT/TRX balance. The account balance is reconciled to on-chain
   * USDT.
   */
  @Get('admin/real-accounts')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: 'Real accounts with TRC20 address and on-chain balance' })
  realAccounts() {
    return this.wallet.getRealAccountsWithWallet();
  }

  @Get('admin/deposits')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: 'Recent on-chain deposits (admin)' })
  deposits() {
    return this.wallet.listDeposits();
  }

  @Get('admin/deposits/:accountId')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({ summary: 'Deposit log for a specific account' })
  accountDeposits(@Param('accountId', ParseIntPipe) accountId: number) {
    return this.wallet.listDeposits(accountId);
  }
}
