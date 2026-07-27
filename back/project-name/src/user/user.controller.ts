import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
  UseInterceptors,
  ClassSerializerInterceptor,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { User } from './user.entity';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { isSuperAdminSlug } from '../auth/role-slugs';
import { RoleService } from '../role/role.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class UserController {
  constructor(
    private readonly service: UserService,
    private readonly roles: RoleService,
  ) {}

  @Post()
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Create a user (staff)' })
  @ApiResponse({ status: 201, type: User })
  async create(@Request() req: any, @Body() dto: CreateUserDto) {
    await this.assertAssignableRole(req.user, dto.roleId);
    return this.service.create(dto);
  }

  @Get()
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'List users (paginated + filters)' })
  @ApiResponse({ status: 200 })
  findAll(@Query() query: ListUsersQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Get a user by id' })
  @ApiResponse({ status: 200, type: User })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Update a user (role, active, …)' })
  @ApiResponse({ status: 200, type: User })
  async update(
    @Request() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    if (dto.password != null && !isSuperAdminSlug(req.user?.role?.slug)) {
      throw new ForbiddenException('Only Super Admin can reset passwords');
    }
    if (dto.roleId != null) {
      await this.assertAssignableRole(req.user, dto.roleId);
    }
    await this.assertSafeSelfEdit(req.user, id, dto);
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Delete a user (super admin only)' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  /** Only Super Admin may assign super_admin; Admin may assign admin/support/user. */
  private async assertAssignableRole(
    actor: User,
    roleId?: number | null,
  ) {
    if (roleId == null) return;
    const role = await this.roles.findOne(roleId);
    if (role.slug === 'super_admin' && !isSuperAdminSlug(actor?.role?.slug)) {
      throw new ForbiddenException('Only Super Admin can assign Super Admin');
    }
  }

  /** Cannot deactivate yourself or strip your own Super Admin role. */
  private async assertSafeSelfEdit(
    actor: User,
    targetId: number,
    dto: UpdateUserDto,
  ) {
    if (actor.id !== targetId) {
      // Non–super-admin cannot edit a Super Admin account
      if (!isSuperAdminSlug(actor?.role?.slug)) {
        const target = await this.service.findOne(targetId);
        if (target.role?.slug === 'super_admin') {
          throw new ForbiddenException('Cannot modify a Super Admin');
        }
      }
      return;
    }
    if (dto.isActive === false) {
      throw new ForbiddenException('Cannot deactivate your own account');
    }
    if (dto.roleId != null) {
      const role = await this.roles.findOne(dto.roleId);
      if (
        isSuperAdminSlug(actor?.role?.slug) &&
        role.slug !== 'super_admin'
      ) {
        throw new ForbiddenException('Cannot demote your own Super Admin role');
      }
    }
  }
}
