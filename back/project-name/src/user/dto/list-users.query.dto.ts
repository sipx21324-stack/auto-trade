import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class ListUsersQueryDto {
  @ApiPropertyOptional({ description: 'Search name, email, or id' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'Role slug filter' })
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional({ description: 'Role id filter' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  roleId?: number;

  @ApiPropertyOptional({ enum: ['all', 'active', 'inactive'] })
  @IsOptional()
  @IsIn(['all', 'active', 'inactive'])
  status?: 'all' | 'active' | 'inactive';

  @ApiPropertyOptional({
    enum: ['all', 'google', 'telegram', 'password', 'oauth'],
  })
  @IsOptional()
  @IsIn(['all', 'google', 'telegram', 'password', 'oauth'])
  auth?: 'all' | 'google' | 'telegram' | 'password' | 'oauth';

  @ApiPropertyOptional({
    enum: ['all', 'none', 'pending', 'approved', 'rejected'],
  })
  @IsOptional()
  @IsIn(['all', 'none', 'pending', 'approved', 'rejected'])
  kyc?: 'all' | 'none' | 'pending' | 'approved' | 'rejected';

  @ApiPropertyOptional({ description: 'ISO date — createdAt >= ' })
  @IsOptional()
  @IsString()
  createdFrom?: string;

  @ApiPropertyOptional({ description: 'ISO date — createdAt <= ' })
  @IsOptional()
  @IsString()
  createdTo?: string;

  @ApiPropertyOptional({ description: 'ISO date — lastLoginAt >= ' })
  @IsOptional()
  @IsString()
  lastLoginFrom?: string;

  @ApiPropertyOptional({ description: 'ISO date — lastLoginAt <= ' })
  @IsOptional()
  @IsString()
  lastLoginTo?: string;

  @ApiPropertyOptional({ description: 'Only users who never logged in' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  neverLoggedIn?: boolean;

  @ApiPropertyOptional({
    enum: [
      'id',
      'name',
      'email',
      'createdAt',
      'updatedAt',
      'lastLoginAt',
    ],
  })
  @IsOptional()
  @IsIn(['id', 'name', 'email', 'createdAt', 'updatedAt', 'lastLoginAt'])
  sort?:
    | 'id'
    | 'name'
    | 'email'
    | 'createdAt'
    | 'updatedAt'
    | 'lastLoginAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
