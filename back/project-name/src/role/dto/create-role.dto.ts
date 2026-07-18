import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Administrator' })
  @IsNotEmpty()
  @IsString()
  name: string;

  @ApiProperty({ example: 'admin' })
  @IsNotEmpty()
  @IsString()
  slug: string;

  @ApiProperty({
    required: false,
    example: ['user:read', 'user:write'],
    type: [String],
  })
  @IsOptional()
  permissions?: string[];
}
