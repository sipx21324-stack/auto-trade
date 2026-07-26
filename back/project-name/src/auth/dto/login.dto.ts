import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'secret123' })
  @IsNotEmpty()
  password: string;

  @ApiProperty({
    required: false,
    description: 'Google Authenticator code when 2FA is on',
  })
  @IsOptional()
  @IsString()
  totpCode?: string;
}
