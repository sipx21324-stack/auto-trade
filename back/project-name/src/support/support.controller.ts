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
import { SupportService } from './support.service';
import {
  CreateTicketDto,
  ReplyTicketDto,
  UpdateTicketStatusDto,
} from './dto/support.dto';
import { User } from '../user/user.entity';

@ApiTags('support')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get('unread')
  @ApiOperation({ summary: 'Unread support message count' })
  unread(@Request() req: { user: User }) {
    return this.support.unreadSummary(req.user);
  }

  @Get('mine')
  @ApiOperation({ summary: 'List my support tickets' })
  mine(@Request() req: { user: User }) {
    return this.support.listMine(req.user);
  }

  @Get('mine/active')
  @ApiOperation({ summary: 'Get my active open/pending ticket with messages' })
  active(@Request() req: { user: User }) {
    return this.support.getActiveMine(req.user);
  }

  @Post('tickets')
  @ApiOperation({ summary: 'Open a new support ticket' })
  create(
    @Request() req: { user: User },
    @Body() body: CreateTicketDto,
  ) {
    return this.support.createTicket(req.user, body.subject, body.message);
  }

  @Get('tickets/:id')
  @ApiOperation({ summary: 'Get ticket thread (owner or admin)' })
  getOne(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.support.getTicketForUser(req.user, id);
  }

  @Post('tickets/:id/reply')
  @ApiOperation({ summary: 'Reply to a ticket' })
  reply(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReplyTicketDto,
  ) {
    return this.support.reply(req.user, id, body.message);
  }

  @Get('admin/tickets')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin', 'support')
  @ApiOperation({ summary: 'Admin: list all support tickets' })
  adminList(@Query('status') status?: string) {
    return this.support.listAdmin(status);
  }

  @Patch('admin/tickets/:id/status')
  @UseGuards(RolesGuard)
  @Roles('super_admin', 'admin', 'support')
  @ApiOperation({ summary: 'Admin: update ticket status' })
  setStatus(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateTicketStatusDto,
  ) {
    return this.support.setStatus(req.user, id, body.status);
  }
}
