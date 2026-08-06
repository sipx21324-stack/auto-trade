import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { User } from '../user/user.entity';
import { AiStrategyService } from './ai-strategy.service';
import { AiStrategyEventsService } from './ai-strategy-events.service';
import type { AiStrategySpec, FeedTab } from './ai-strategy.types';

@ApiTags('ai-strategy')
@Controller('ai-strategy')
export class AiStrategyController {
  constructor(
    private readonly strategies: AiStrategyService,
    private readonly events: AiStrategyEventsService,
  ) {}

  @Get('feed')
  @ApiOperation({ summary: 'AI Strategy discovery feed (Hot / ROI / WR)' })
  feed(
    @Query('tab') tab?: string,
    @Query('symbol') symbol?: string,
    @Query('limit') limit?: string,
  ) {
    const t = (tab === 'roi' || tab === 'wr' ? tab : 'hot') as FeedTab;
    return this.strategies.feed(t, symbol, Number(limit ?? 24));
  }

  @Get('status')
  status() {
    return { live: this.strategies.liveEnabled() };
  }

  @Post('generate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  generate(
    @Body()
    body: { prompt?: string; symbol?: string; lang?: 'fa' | 'en' },
  ) {
    return this.strategies.generate({
      prompt: String(body.prompt ?? ''),
      symbol: body.symbol,
      lang: body.lang,
    });
  }

  @Post('compose')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Context pack → AI strategy → Lean backtest gate (arm_allowed | draft_only)',
  })
  compose(
    @Request() req: { user: User },
    @Body()
    body: {
      symbol?: string;
      prompt?: string;
      lang?: 'fa' | 'en';
      runLean?: boolean;
    },
  ) {
    return this.strategies.compose(req.user, {
      symbol: body.symbol,
      prompt: body.prompt,
      lang: body.lang,
      runLean: body.runLean,
    });
  }

  @Post('chat')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  chat(
    @Body()
    body: {
      message?: string;
      spec?: AiStrategySpec;
      lang?: 'fa' | 'en';
    },
  ) {
    return this.strategies.chat({
      message: String(body.message ?? ''),
      spec: body.spec as AiStrategySpec,
      lang: body.lang,
    });
  }

  @Get('instances/mine')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  mine(
    @Request() req: { user: User },
    @Query('status') status?: string,
  ) {
    const statuses = status
      ? status.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    return this.strategies.mine(req.user, statuses);
  }

  @Get('instances/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  getOne(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.strategies.get(req.user, id);
  }

  @Post('instances')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  create(
    @Request() req: { user: User },
    @Body()
    body: {
      accountId: number;
      name?: string;
      symbol?: string;
      templateId?: number;
      spec?: AiStrategySpec;
      explanation?: string;
      marginUsdt?: number;
      tpRoiPct?: number;
      slRoiPct?: number;
      timezone?: string;
      addOnRepeat?: boolean;
    },
  ) {
    return this.strategies.createInstance(req.user, body);
  }

  @Post('instances/:id/arm')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  arm(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      marginUsdt: number;
      tpRoiPct?: number;
      slRoiPct?: number;
      timezone?: string;
      addOnRepeat?: boolean;
      agreed?: boolean;
    },
  ) {
    return this.strategies.arm(req.user, id, body);
  }

  @Post('instances/:id/pause')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  pause(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.strategies.pause(req.user, id);
  }

  @Post('instances/:id/resume')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  resume(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.strategies.resume(req.user, id);
  }

  @Post('instances/:id/stop')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  stop(
    @Request() req: { user: User },
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.strategies.stop(req.user, id);
  }

  @Post('import/:templateId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  importTpl(
    @Request() req: { user: User },
    @Param('templateId', ParseIntPipe) templateId: number,
    @Body() body: { accountId: number },
  ) {
    return this.strategies.importById(req.user, body.accountId, templateId);
  }

  @Get('events/sources')
  sources() {
    return this.events.listSources();
  }

  @Post('events/webhook/:sourceId')
  @ApiOperation({ summary: 'VIP event ingest webhook' })
  webhook(
    @Param('sourceId', ParseIntPipe) sourceId: number,
    @Headers('x-webhook-secret') secretHeader: string | undefined,
    @Body()
    body: {
      text?: string;
      symbol?: string;
      at?: string;
      secret?: string;
    },
  ) {
    const secret = secretHeader || body.secret || '';
    return this.events.ingestWebhook(sourceId, secret, body);
  }

  @Post('events/sync-news')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  syncNews() {
    return this.events.syncNewsKeywords(true);
  }

  @Get('admin/sources')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  adminSources() {
    return this.events.adminListSources();
  }

  @Post('admin/sources')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  upsertSource(
    @Body()
    body: {
      id?: number;
      handle: string;
      label: string;
      keywords?: string[];
      webhookSecret?: string;
      active?: boolean;
    },
  ) {
    return this.events.upsertSource(body);
  }
}
