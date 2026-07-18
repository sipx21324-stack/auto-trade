import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsInt,
  Min,
} from 'class-validator';

export class CreateAccountDto {
  @ApiProperty({ example: 'My Demo Account' })
  @IsNotEmpty()
  @IsString()
  label: string;

  @ApiPropertyOptional({ enum: ['demo', 'real'], example: 'demo' })
  @IsOptional()
  @IsIn(['demo', 'real'])
  type?: 'demo' | 'real';

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  balance?: number;

  @ApiPropertyOptional({ example: 'USDT' })
  @IsOptional()
  @IsString()
  currency?: string;

  // Required when an admin creates an account on behalf of another user.
  @ApiPropertyOptional({ example: 1, description: 'Owner user id (admin only)' })
  @IsOptional()
  @IsInt()
  userId?: number;
}
