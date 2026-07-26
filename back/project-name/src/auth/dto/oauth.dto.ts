import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class TelegramAuthDto {
  @ApiProperty({
    description: 'Telegram WebApp initData raw string',
    required: false,
  })
  @IsOptional()
  @IsString()
  initData?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  id?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  first_name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  last_name?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  username?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  photo_url?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  auth_date?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  hash?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  totpCode?: string;
}

export class GoogleAuthDto {
  @ApiProperty({ description: 'OAuth authorization code from Google' })
  @IsString()
  code: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  redirectUri?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  totpCode?: string;
}

export class TotpEnableDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  code: string;
}

export class TotpDisableDto {
  @ApiProperty()
  @IsString()
  @MinLength(6)
  code: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  password?: string;
}

export class NotifyPrefsDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  notifyTelegram?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  notifyEmail?: boolean;
}

export class LoginTotpDto {
  @ApiProperty()
  @IsString()
  pendingToken: string;

  @ApiProperty()
  @IsString()
  @MinLength(6)
  code: string;
}

export class KycReviewDto {
  @ApiProperty({ enum: ['approved', 'rejected'] })
  @IsString()
  status: 'approved' | 'rejected';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  note?: string;
}
