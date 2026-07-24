import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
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
import type { EvmNetwork } from './evm-rpc.service';

@ApiTags('wallet')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly accounts: AccountService,
  ) {}

  /** Returns the deposit address for one of the caller's real accounts (default TRC20). */
  @Get('accounts/:id/address')
  @ApiOperation({ summary: 'Get (or assign) a USDT deposit address (query: network=trc20|bep20|erc20)' })
  async address(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Query('network') network?: string,
  ): Promise<DepositAddress> {
    const user = req.user;
    const isAdmin = user?.role?.slug === 'admin';
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    const net =
      network === 'bep20' || network === 'erc20' || network === 'trc20'
        ? network
        : 'trc20';
    return this.wallet.getOrAssignAddress(id, net);
  }

  /** Returns deposit addresses + live on-chain balances for all enabled networks. */
  @Get('accounts/:id/deposit-status')
  @ApiOperation({ summary: 'Get multi-network USDT deposit status' })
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

  @Post('admin/credit-tx')
  @UseGuards(RolesGuard)
  @Roles('admin')
  @ApiOperation({
    summary: 'Manually credit an EVM USDT deposit by transaction hash',
  })
  creditTx(
    @Body() body: { network?: string; txId?: string },
  ) {
    const network = body.network === 'erc20' ? 'erc20' : 'bep20';
    const txId = String(body.txId ?? '').trim();
    if (!/^0x[a-fA-F0-9]{64}$/.test(txId)) {
      return { error: 'Invalid txId' };
    }
    return this.wallet.creditEvmTx(network as EvmNetwork, txId);
  }
}
