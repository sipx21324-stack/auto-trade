import {
  Body,
  Controller,
  Get,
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
import { CopyTradeService } from './copy-trade.service';
import {
  AdminListCopyTradeQueryDto,
  AdminUpdateCopyTradeDto,
  FollowCopyTradeDto,
  RequestCopyTradeDto,
} from './dto/copy-trade.dto';

@ApiTags('copy-trade')
@Controller('copy-trade')
export class CopyTradeController {
  constructor(private readonly copyTrade: CopyTradeService) {}

  @Get('leaders')
  @ApiOperation({ summary: 'Public list of copy-trade master desks' })
  leaders() {
    return this.copyTrade.listLeaders();
  }

  @Get('leaders/:accountId')
  @ApiOperation({ summary: 'Public lead-trader profile by real account id' })
  leaderProfile(@Param('accountId', ParseIntPipe) accountId: number) {
    return this.copyTrade.getLeaderProfile(accountId);
  }

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List my copy-trade account requests (become lead)' })
  mine(@Request() req: { user: User }) {
    return this.copyTrade.listMine(req.user);
  }

  @Get('subscriptions')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'My active/stopped copy subscriptions' })
  subscriptions(@Request() req: { user: User }) {
    return this.copyTrade.listMySubscriptions(req.user);
  }

  @Get('history')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'My copy-trade fill history' })
  history(@Request() req: { user: User }) {
    return this.copyTrade.listMyHistory(req.user);
  }

  @Get('subscriptions/lead/:accountId')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'My active subscription for a lead (if any)' })
  myForLead(
    @Request() req: { user: User },
    @Param('accountId', ParseIntPipe) accountId: number,
  ) {
    return this.copyTrade.myActiveForLead(req.user, accountId);
  }

  @Post('follow')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Allocate USDT and start copying a lead trader',
  })
  follow(
    @Request() req: { user: User },
    @Body() body: FollowCopyTradeDto,
  ) {
    return this.copyTrade.follow(req.user, body);
  }

  @Post('subscriptions/:id/stop')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Stop copying — close mirrors and return balance' })
  stop(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.copyTrade.stop(req.user, id);
  }

  @Post('request')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Request a copy-trade account (pending admin)' })
  request(
    @Request() req: { user: User },
    @Body() body: RequestCopyTradeDto,
  ) {
    return this.copyTrade.request(req.user, body.displayName);
  }

  @Get('admin')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: list copy-trade requests' })
  adminList(@Query() query: AdminListCopyTradeQueryDto) {
    return this.copyTrade.adminList(query.status);
  }

  @Patch('admin/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiOperation({ summary: 'Admin: approve / reject copy-trade request' })
  adminUpdate(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: AdminUpdateCopyTradeDto,
  ) {
    return this.copyTrade.adminUpdate(id, body, req.user);
  }
}
