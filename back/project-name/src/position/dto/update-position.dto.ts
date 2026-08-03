import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, Min, ValidateIf } from 'class-validator';

/** Update protective levels on an open position. Pass `null` to clear. */
export class UpdatePositionDto {
  @ApiPropertyOptional({ example: 61000, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsNumber()
  @Min(0)
  stopLoss?: number | null;

  @ApiPropertyOptional({ example: 66000, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsNumber()
  @Min(0)
  takeProfit?: number | null;
}
