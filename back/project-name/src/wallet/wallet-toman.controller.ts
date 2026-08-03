import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { WalletTomanChargeService } from './wallet-toman-charge.service';

class WalletTomanChargeDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  accountId: number;

  @IsOptional()
  @IsString()
  packageId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100_000)
  amountToman?: number;

  /** USDT | EUR | GBP */
  @IsOptional()
  @IsString()
  asset?: string;
}

@ApiTags('wallet-toman')
@Controller('wallet/toman')
export class WalletTomanController {
  constructor(private readonly toman: WalletTomanChargeService) {}

  @Get('packages')
  @ApiOperation({ summary: 'List toman wallet charge packages (live Bitpin rate)' })
  async packages() {
    const data = await this.toman.packages();
    return {
      ...data,
      gateway: 'zarinpal',
    };
  }

  @Post('charge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start ZarinPal payment to charge trading wallet' })
  charge(
    @Request() req: { user: { id: number } },
    @Body() body: WalletTomanChargeDto,
  ) {
    return this.toman.createCharge({
      userId: req.user.id,
      accountId: body.accountId,
      packageId: body.packageId,
      amountToman: body.amountToman,
      asset: body.asset,
    });
  }

  @Get('verify')
  @ApiOperation({ summary: 'ZarinPal callback verify for wallet toman charge' })
  verify(
    @Query('Authority') Authority?: string,
    @Query('Status') Status?: string,
    @Query('paymentId') paymentId?: string,
  ) {
    return this.toman.verifyCallback({ Authority, Status, paymentId });
  }

  @Get('admin/payments')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: wallet toman payment log' })
  adminPayments(@Query('limit') limit?: string) {
    return this.toman.listAdmin(limit ? Number(limit) : 200);
  }
}
