import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateAccountDto {
  @ApiPropertyOptional({ example: 'Renamed Account' })
  @IsOptional()
  @IsString()
  label?: string;

  @ApiPropertyOptional({
    enum: ['demo', 'real', 'prop', 'autotrade', 'copy'],
    example: 'real',
  })
  @IsOptional()
  @IsIn(['demo', 'real', 'prop', 'autotrade', 'copy'])
  type?: 'demo' | 'real' | 'prop' | 'autotrade' | 'copy';

  @ApiPropertyOptional({ example: 25000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  balance?: number;

  @ApiPropertyOptional({ example: 'USDT' })
  @IsOptional()
  @IsString()
  currency?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === 1)
  @IsBoolean()
  isActive?: boolean;
}
