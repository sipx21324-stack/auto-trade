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
import { isAdminSlug } from '../auth/role-slugs';
import { WalletService } from './wallet.service';
import { ExchangeOpsService } from './exchange-ops.service';
import { AccountService } from '../account/account.service';
import { LedgerService } from '../account/ledger.service';
import { DepositAddress } from './wallet.entity';
import type { EvmNetwork } from './evm-rpc.service';
import type { LedgerType } from '../account/ledger-entry.entity';

@ApiTags('wallet')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('wallet')
export class WalletController {
  constructor(
    private readonly wallet: WalletService,
    private readonly accounts: AccountService,
    private readonly ledger: LedgerService,
    private readonly exchangeOps: ExchangeOpsService,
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
    const isAdmin = isAdminSlug(user?.role?.slug);
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    const net =
      network === 'bep20' ||
      network === 'erc20' ||
      network === 'trc20' ||
      network === 'solana'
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
    const isAdmin = isAdminSlug(user?.role?.slug);
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    return this.wallet.getAccountDepositStatus(id);
  }

  /** Owner (or admin): accounting ledger for a trading account. */
  @Get('accounts/:id/ledger')
  @ApiOperation({ summary: 'Ledger / account log for an owned account' })
  async accountLedgerForOwner(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    const user = req.user;
    const isAdmin = isAdminSlug(user?.role?.slug);
    if (!isAdmin) {
      const owned = await this.accounts.findOne(id, user);
      if (!owned || owned.userId !== user.id) {
        throw new ForbiddenException('You do not own this account');
      }
    }
    return this.ledger.listByAccount(id, {
      type: type as LedgerType | undefined,
      limit: limit ? Number(limit) : 200,
    });
  }

  /** Admin-only: HD wallet overview + recent deposits. */
  @Get('admin/state')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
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
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Real accounts with TRC20 address and on-chain balance' })
  realAccounts() {
    return this.wallet.getRealAccountsWithWallet();
  }

  @Get('admin/deposits')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Recent on-chain deposits (admin)' })
  deposits() {
    return this.wallet.listDeposits();
  }

  @Get('admin/deposits/:accountId')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Deposit log for a specific account' })
  accountDeposits(@Param('accountId', ParseIntPipe) accountId: number) {
    return this.wallet.listDeposits(accountId);
  }

  @Get('admin/ledger/:accountId')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Accounting ledger entries for an account' })
  accountLedger(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ledger.listByAccount(accountId, {
      type: type as LedgerType | undefined,
      limit: limit ? Number(limit) : 200,
    });
  }

  @Get('admin/exchange-ops')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Exchange ops journal (Toobit/LBank)' })
  exchangeOpsList(
    @Query('accountId') accountId?: string,
    @Query('limit') limit?: string,
  ) {
    return this.exchangeOps.list({
      accountId: accountId ? Number(accountId) : undefined,
      limit: limit ? Number(limit) : 200,
    });
  }

  @Post('admin/credit-tx')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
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

  @Get('admin/transfer-to-lbank/preview')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Preview HD → LBank USDT transfer (balances + deposit address)',
  })
  transferToLbankPreview(
    @Query('accountId', ParseIntPipe) accountId: number,
    @Query('network') network?: string,
  ) {
    return this.wallet.transferToLbankPreview({
      accountId,
      network: network === 'erc20' ? 'erc20' : 'bep20',
    });
  }

  @Post('admin/transfer-to-lbank')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Send on-chain USDT from account HD wallet to LBank deposit address',
  })
  transferToLbank(
    @Body()
    body: { accountId?: number; network?: string; amount?: number | string },
  ) {
    const accountId = Number(body.accountId);
    const amount = Number(body.amount);
    if (!Number.isFinite(accountId) || accountId <= 0) {
      return { error: 'accountId required' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: 'amount must be > 0' };
    }
    return this.wallet.transferToLbank({
      accountId,
      network: body.network === 'erc20' ? 'erc20' : 'bep20',
      amount,
    });
  }

  @Get('admin/transfer-to-toobit/preview')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Preview HD → Toobit USDT transfer (balances + deposit address)',
  })
  transferToToobitPreview(
    @Query('accountId', ParseIntPipe) accountId: number,
    @Query('network') network?: string,
  ) {
    return this.wallet.transferToToobitPreview({
      accountId,
      network: network === 'erc20' ? 'erc20' : 'bep20',
    });
  }

  @Post('admin/transfer-to-toobit')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Send on-chain USDT from account HD wallet to Toobit (BSC/BEP20)',
  })
  transferToToobit(
    @Body()
    body: { accountId?: number; network?: string; amount?: number | string },
  ) {
    const accountId = Number(body.accountId);
    const amount = Number(body.amount);
    if (!Number.isFinite(accountId) || accountId <= 0) {
      return { error: 'accountId required' };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { error: 'amount must be > 0' };
    }
    return this.wallet.transferToToobit({
      accountId,
      network: body.network === 'erc20' ? 'erc20' : 'bep20',
      amount,
    });
  }

  @Get('admin/gas-wallet')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'BSC master gas wallet status (BNB fee wallet)' })
  gasWallet() {
    return this.wallet.getBscGasWalletStatus();
  }

  @Post('admin/gas-wallet/topup')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Send BNB from master gas wallet → account BEP20 deposit address',
  })
  topupGas(
    @Body() body: { accountId?: number; amount?: number | string },
  ) {
    const accountId = Number(body.accountId);
    if (!Number.isFinite(accountId) || accountId <= 0) {
      return { error: 'accountId required' };
    }
    const amount =
      body.amount != null && body.amount !== ''
        ? Number(body.amount)
        : undefined;
    return this.wallet.topupAccountBnb(accountId, amount);
  }
}
