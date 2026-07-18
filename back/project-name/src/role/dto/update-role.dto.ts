import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class UpdateRoleDto {
  @ApiProperty({ required: false, example: 'Administrator' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiProperty({ required: false, example: 'admin' })
  @IsOptional()
  @IsString()
  slug?: string;

  @ApiProperty({
    required: false,
    example: ['user:read'],
    type: [String],
  })
  @IsOptional()
  permissions?: string[];
}
