import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/**
 * Body for the deposit/withdraw endpoints. The transaction `kind` is implied
 * by the route itself, so it must NOT be part of the payload (and is rejected
 * by the DTO if present) — preventing callers from spoofing the kind.
 */
export class AmountDto {
  @ApiProperty({ example: 1500 })
  @IsNumber()
  @Min(0.01)
  amount: number;

  @ApiPropertyOptional({ example: 'USDT' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: 'Initial funding' })
  @IsOptional()
  @IsString()
  note?: string;
}
