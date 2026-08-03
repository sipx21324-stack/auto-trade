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
import { FUNDING_PLAN_IDS } from '../funding-plans';

const STATUSES = [
  'pending',
  'challenge',
  'passed',
  'funded',
  'failed',
  'reset',
] as const;

export class RequestFundingDto {
  @ApiProperty({ enum: FUNDING_PLAN_IDS })
  @IsIn(FUNDING_PLAN_IDS)
  planId: (typeof FUNDING_PLAN_IDS)[number];
}

export class AdminCreateFundingDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  userId: number;

  @ApiProperty({ enum: FUNDING_PLAN_IDS })
  @IsIn(FUNDING_PLAN_IDS)
  planId: (typeof FUNDING_PLAN_IDS)[number];

  @ApiPropertyOptional({ enum: STATUSES, default: 'challenge' })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNote?: string;

  @ApiPropertyOptional({
    description: 'Skip charging entry fee (comp / approve without balance)',
  })
  @IsOptional()
  @IsBoolean()
  waiveFee?: boolean;
}

export class AdminUpdateFundingDto {
  @ApiPropertyOptional({ enum: STATUSES })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];

  @ApiPropertyOptional({
    description: 'Skip charging entry fee (comp / approve without balance)',
  })
  @IsOptional()
  @IsBoolean()
  waiveFee?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  equity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  pnlUsdt?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  pnlPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  dailyDdUsedUsdt?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  maxDdUsedUsdt?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  tradingDays?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  successfulPayouts?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  profitSplitTraderPct?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  adminNote?: string | null;
}

export class AdminListFundingQueryDto {
  @ApiPropertyOptional({
    enum: [...STATUSES, 'ALL'],
  })
  @IsOptional()
  @IsIn([...STATUSES, 'ALL'])
  status?: (typeof STATUSES)[number] | 'ALL';
}
