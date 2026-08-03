import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { User } from '../user/user.entity';
import { StakingService } from './staking.service';
import {
  AdminCreateProductDto,
  AdminUpdateProductDto,
  AdminCreditEthDto,
  AdminCreditAssetDto,
  ClaimDto,
  StakeDto,
  UnstakeDto,
} from './dto/staking.dto';

@ApiTags('staking')
@Controller('staking')
export class StakingController {
  constructor(private readonly staking: StakingService) {}

  // ─── Public / user ──────────────────────────────────────────

  @Get('products')
  @ApiOperation({ summary: 'List enabled staking products' })
  products() {
    return this.staking.listProducts(false);
  }

  @Get('my')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List my staking positions' })
  mine(@Request() req: { user: User }) {
    return this.staking.listMine(req.user);
  }

  @Get('history')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'My staking transaction history' })
  history(@Request() req: { user: User }) {
    return this.staking.history(req.user);
  }

  @Post('stake')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Stake into a product (freeze wallet balance)' })
  stake(@Request() req: { user: User }, @Body() body: StakeDto) {
    return this.staking.stake(req.user, body);
  }

  @Post('claim')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Claim pending rewards' })
  claim(@Request() req: { user: User }, @Body() body: ClaimDto) {
    return this.staking.claim(req.user, body);
  }

  @Post('unstake')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Unstake (after lock period if any)' })
  unstake(@Request() req: { user: User }, @Body() body: UnstakeDto) {
    return this.staking.unstake(req.user, body);
  }

  // ─── Admin ──────────────────────────────────────────────────

  @Get('admin/stats')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: TVL, rewards, products, positions' })
  adminStats() {
    return this.staking.adminStats();
  }

  @Get('admin/products')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: all products (incl. disabled)' })
  adminProducts() {
    return this.staking.listProducts(true);
  }

  @Post('admin/products')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: create staking product' })
  adminCreateProduct(@Body() body: AdminCreateProductDto) {
    return this.staking.adminCreateProduct(body);
  }

  @Patch('admin/products/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: update product (APR, enable, …)' })
  adminUpdateProduct(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: AdminUpdateProductDto,
  ) {
    return this.staking.adminUpdateProduct(id, body);
  }

  @Post('admin/positions/:id/force-unstake')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: force-unstake (bypass lock)' })
  adminForceUnstake(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.staking.adminForceUnstake(id, req.user);
  }

  @Post('admin/accrue')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: manually trigger reward accrual' })
  adminAccrue() {
    return this.staking.accrueRewards();
  }

  @Post('admin/credit-eth')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Admin: credit ETH ledger balance (until ETH deposit watcher exists)',
  })
  adminCreditEth(
    @Request() req: { user: User },
    @Body() body: AdminCreditEthDto,
  ) {
    return this.staking.adminCreditEth(body.accountId, body.amount, req.user);
  }

  @Post('admin/credit-asset')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Admin: credit ETH / BTC / GOLD / USDT for staking tests',
  })
  adminCreditAsset(
    @Request() req: { user: User },
    @Body() body: AdminCreditAssetDto,
  ) {
    return this.staking.adminCreditAsset(
      body.accountId,
      body.asset,
      body.amount,
      req.user,
    );
  }
}
