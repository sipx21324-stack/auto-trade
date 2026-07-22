import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateTicketDto {
  @ApiProperty({ example: 'مشکل واریز' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  subject: string;

  @ApiProperty({ example: 'سلام، واریزم هنوز تأیید نشده.' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message: string;
}

export class ReplyTicketDto {
  @ApiProperty({ example: 'لطفاً هش تراکنش را بفرستید.' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message: string;
}

export class UpdateTicketStatusDto {
  @ApiProperty({ enum: ['OPEN', 'PENDING', 'CLOSED'] })
  @IsIn(['OPEN', 'PENDING', 'CLOSED'])
  status: 'OPEN' | 'PENDING' | 'CLOSED';
}

export class ListTicketsQueryDto {
  @ApiPropertyOptional({ enum: ['OPEN', 'PENDING', 'CLOSED', 'ALL'] })
  @IsOptional()
  @IsIn(['OPEN', 'PENDING', 'CLOSED', 'ALL'])
  status?: 'OPEN' | 'PENDING' | 'CLOSED' | 'ALL';
}
