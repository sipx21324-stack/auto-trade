import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateUserDto {
  @ApiProperty({ required: false, example: 'John Doe' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ required: false, example: 'john@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ required: false, example: 'secret123', minLength: 6 })
  @IsOptional()
  @MinLength(6)
  password?: string;

  @ApiProperty({ required: false, example: 1 })
  @IsOptional()
  roleId?: number;
}
