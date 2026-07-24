import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @ApiProperty({ required: false, example: 'Ali Reza' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @ApiProperty({ required: false, example: 'ali@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'old-password' })
  @IsString()
  @MinLength(6)
  currentPassword: string;

  @ApiProperty({ example: 'new-password' })
  @IsString()
  @MinLength(6)
  newPassword: string;
}

export class DeleteAccountDto {
  @ApiProperty({ example: 'current-password' })
  @IsString()
  @MinLength(6)
  password: string;
}
