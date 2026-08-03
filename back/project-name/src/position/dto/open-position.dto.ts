import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { type Side } from '../position.entity';

export class OpenPositionDto {
  @ApiProperty({ example: 'BTC/USDT' })
  @IsNotEmpty()
  @IsString()
  symbol: string;

  @ApiProperty({ enum: ['long', 'short'] })
  @IsIn(['long', 'short'])
  side: Side;

  @ApiPropertyOptional({ enum: ['market', 'limit', 'stop'] })
  @IsOptional()
  @IsIn(['market', 'limit', 'stop'])
  orderType?: 'market' | 'limit' | 'stop';

  // Required for limit/stop orders.
  @ApiPropertyOptional({ example: 62000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  triggerPrice?: number;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Min(1)
  accountId: number;

  // Size in base asset (e.g. BTC).
  @ApiProperty({ example: 0.05 })
  @IsNumber()
  @Min(0.00000001)
  quantity: number;

  // Entry price. For market orders the backend overrides this with the live
  // price; for limit/stop it defaults to the trigger price.
  @ApiPropertyOptional({ example: 63000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  entryPrice?: number;

  @ApiProperty({ example: 20, minimum: 1, maximum: 200 })
  @IsNumber()
  @Min(1)
  @Max(200)
  leverage: number;

  @ApiPropertyOptional({ example: 61000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  stopLoss?: number;

  @ApiPropertyOptional({ example: 66000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  takeProfit?: number;
}

export class ClosePositionDto {
  @ApiPropertyOptional({ example: 64000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  price?: number;
}
