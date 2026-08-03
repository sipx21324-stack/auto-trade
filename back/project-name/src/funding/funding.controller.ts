import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { User } from '../user/user.entity';
import { FundingService } from './funding.service';
import {
  AdminCreateFundingDto,
  AdminListFundingQueryDto,
  AdminUpdateFundingDto,
  RequestFundingDto,
} from './dto/funding.dto';

@ApiTags('funding')
@Controller('funding')
export class FundingController {
  constructor(private readonly funding: FundingService) {}

  @Get('plans')
  @ApiOperation({ summary: 'Public funding plan catalog' })
  plans() {
    return this.funding.listPlans();
  }

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List my funding challenges' })
  mine(@Request() req: { user: User }) {
    return this.funding.listMine(req.user);
  }

  @Post('request')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Request a funding challenge (pending)' })
  request(
    @Request() req: { user: User },
    @Body() body: RequestFundingDto,
  ) {
    return this.funding.request(req.user, body.planId);
  }

  @Post('mine/:id/cancel')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Cancel my pending funding request' })
  cancelPending(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.funding.cancelPending(req.user, id);
  }

  @Get('admin/summary')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: funding pending counts for nav badges' })
  adminSummary() {
    return this.funding.adminSummary();
  }

  @Get('admin')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: list funding challenges' })
  adminList(@Query() query: AdminListFundingQueryDto) {
    return this.funding.adminList(query.status);
  }

  @Post('admin')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: create funding challenge' })
  adminCreate(
    @Request() req: { user: User },
    @Body() body: AdminCreateFundingDto,
  ) {
    return this.funding.adminCreate(body, req.user);
  }

  @Patch('admin/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: update funding challenge' })
  adminUpdate(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: AdminUpdateFundingDto,
  ) {
    return this.funding.adminUpdate(id, body, req.user);
  }

  @Post('admin/:id/sync')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({
    summary: 'Admin: force-sync challenge metrics from positions',
  })
  adminSync(@Param('id', ParseIntPipe) id: number) {
    return this.funding.syncById(id);
  }

  @Post('mine/:id/sync')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'User: refresh my challenge metrics' })
  async mineSync(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    const mine = await this.funding.listMine(req.user);
    if (!mine.some((c) => c.id === id)) {
      throw new NotFoundException('Challenge not found');
    }
    return this.funding.syncById(id);
  }
}
