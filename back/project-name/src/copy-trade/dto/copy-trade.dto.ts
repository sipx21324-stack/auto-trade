import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { CopyTradeRequestStatus } from '../copy-trade-request.entity';

export class RequestCopyTradeDto {
  @ApiPropertyOptional({ example: 'NovaFX' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayName?: string;
}

export class FollowCopyTradeDto {
  @ApiProperty({ example: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  leadAccountId: number;

  @ApiProperty({ example: 1, description: 'Real/demo account to debit' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sourceAccountId: number;

  @ApiProperty({ example: 100, description: 'USDT to allocate to copy desk' })
  @Type(() => Number)
  @IsNumber()
  @Min(10)
  amount: number;
}

export class AdminUpdateCopyTradeDto {
  @ApiProperty({ enum: ['approved', 'rejected', 'pending'] })
  @IsIn(['approved', 'rejected', 'pending'])
  status: CopyTradeRequestStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNote?: string | null;
}

export class AdminListCopyTradeQueryDto {
  @ApiPropertyOptional({ enum: ['pending', 'approved', 'rejected'] })
  @IsOptional()
  @IsIn(['pending', 'approved', 'rejected'])
  status?: CopyTradeRequestStatus;
}
