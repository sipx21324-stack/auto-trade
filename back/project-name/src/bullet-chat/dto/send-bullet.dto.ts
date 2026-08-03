import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class SendBulletDto {
  @ApiProperty({ example: 'BTC-SWAP-USDT' })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  symbol: string;

  @ApiProperty({ example: '63400 will break tonight' })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  body: string;

  @ApiPropertyOptional({ enum: ['bullish', 'bearish', 'neutral'] })
  @IsOptional()
  @IsIn(['bullish', 'bearish', 'neutral'])
  sentiment?: 'bullish' | 'bearish' | 'neutral';
}
