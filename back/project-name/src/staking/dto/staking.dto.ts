import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class StakeDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  accountId: number;

  @ApiProperty({ example: 0.1 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  amount: number;
}

export class ClaimDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  positionId: number;
}

export class UnstakeDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  positionId: number;

  @ApiPropertyOptional({
    description: 'Partial unstake; omit or null = full amount',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  amount?: number;
}

export class AdminCreateProductDto {
  @ApiProperty({ example: 'ETH Lido' })
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'ETH' })
  @IsString()
  @MaxLength(20)
  asset: string;

  @ApiPropertyOptional({ example: 'ethereum' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  network?: string;

  @ApiPropertyOptional({ enum: ['offchain', 'onchain'], default: 'offchain' })
  @IsOptional()
  @IsIn(['offchain', 'onchain'])
  mode?: 'offchain' | 'onchain';

  @ApiPropertyOptional({
    enum: [
      'offchain',
      'eth-lido',
      'sol-validator',
      'usdt-aave',
      'btc-aave',
      'gold-paxg',
    ],
    example: 'eth-lido',
  })
  @IsOptional()
  @IsIn([
    'offchain',
    'eth-lido',
    'sol-validator',
    'usdt-aave',
    'btc-aave',
    'gold-paxg',
  ])
  adapterKey?: string;

  @ApiProperty({ example: 6, description: 'User APR % (offchain) or ignored if onchain' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  apr: number;

  @ApiPropertyOptional({ example: 7, description: 'Network APR %' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  networkApr?: number;

  @ApiPropertyOptional({
    example: 1429,
    description: 'Platform fee in bps of rewards (1429 ≈ 14.29% → 1pp of 7%)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  platformFeeBps?: number;

  @ApiProperty({ example: 0.01 })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minAmount: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lockDays?: number;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  autoCompound?: boolean;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ example: 'ETH' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  rewardAsset?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  validatorAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class AdminUpdateProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  apr?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  networkApr?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  platformFeeBps?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn(['offchain', 'onchain'])
  mode?: 'offchain' | 'onchain';

  @ApiPropertyOptional()
  @IsOptional()
  @IsIn([
    'offchain',
    'eth-lido',
    'sol-validator',
    'usdt-aave',
    'btc-aave',
    'gold-paxg',
  ])
  adapterKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minAmount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  lockDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  autoCompound?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  rewardAsset?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(128)
  validatorAddress?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;
}

export class AdminCreditEthDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  accountId: number;

  @ApiProperty({ example: 0.5 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  amount: number;
}

export class AdminCreditAssetDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  accountId: number;

  @ApiProperty({ example: 'BTC', enum: ['ETH', 'BTC', 'GOLD', 'USDT'] })
  @IsIn(['ETH', 'BTC', 'GOLD', 'USDT'])
  asset: 'ETH' | 'BTC' | 'GOLD' | 'USDT';

  @ApiProperty({ example: 0.01 })
  @Type(() => Number)
  @IsNumber()
  @Min(0.000001)
  amount: number;
}
