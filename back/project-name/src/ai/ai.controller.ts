import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  Logger,
  HttpException,
  HttpStatus,
  UseGuards,
  Request,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiBody,
  ApiParam,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { AiService } from './ai.service';
import { OpenRouterService } from './openrouter.service';
import { AiCreditsService } from './ai-credits.service';
import { PortfolioIntelligenceService } from './portfolio-intelligence.service';
import { AiTraderService } from './ai-trader.service';
import { ModelRouterService } from './model-router.service';
import { NewsRagService } from './vector/news-rag.service';
import {
  AiChatRequestDto,
  AiAnalysisRequestDto,
  AiEnsureRequestDto,
  AiDeskStrategyRequestDto,
} from './dto/ai.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { IsBoolean, IsOptional, IsString } from 'class-validator';

class ChargeCreditsDto {
  @IsString()
  packageId: string;
}

class AiTraderDto {
  @IsString()
  instruction: string;

  @IsOptional()
  @IsBoolean()
  confirm?: boolean;

  @IsOptional()
  accountId?: number;
}

@ApiTags('ai')
@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly aiService: AiService,
    private readonly openRouter: OpenRouterService,
    private readonly credits: AiCreditsService,
    private readonly portfolioAi: PortfolioIntelligenceService,
    private readonly aiTrader: AiTraderService,
    private readonly modelRouter: ModelRouterService,
    private readonly newsRag: NewsRagService,
  ) {}

  @Get('credits')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get AI credit balance for current user' })
  async getCredits(@Request() req: { user: { id: number } }) {
    return this.credits.getBalance(req.user.id);
  }

  @Get('credits/packages')
  @ApiOperation({ summary: 'List AI credit packages (ZarinPal sandbox)' })
  listPackages() {
    return {
      packages: this.credits.packages(),
      gateway: 'zarinpal-sandbox',
    };
  }

  @Post('credits/charge')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start ZarinPal sandbox payment to buy AI credits' })
  @ApiBody({ type: ChargeCreditsDto })
  async charge(
    @Request() req: { user: { id: number } },
    @Body() body: ChargeCreditsDto,
  ) {
    try {
      return await this.credits.createCharge(req.user.id, body.packageId);
    } catch (err) {
      throw new HttpException(
        (err as Error).message,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Get('credits/verify')
  @ApiOperation({ summary: 'ZarinPal callback verify (Authority + Status)' })
  async verifyCredits(
    @Query('Authority') Authority?: string,
    @Query('Status') Status?: string,
    @Query('paymentId') paymentId?: string,
  ) {
    try {
      return await this.credits.verifyCallback({
        Authority,
        Status,
        paymentId,
      });
    } catch (err) {
      throw new HttpException(
        (err as Error).message,
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Post('analyze')
  @ApiOperation({ summary: 'Run full AI trading analysis' })
  @ApiBody({ type: AiAnalysisRequestDto })
  async analyze(@Body() body: AiAnalysisRequestDto) {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'AI API key is not configured (set DEEPSEEK_API_KEY)',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      return await this.aiService.analyze(
        body.symbol ?? 'btc_usdt',
        body.resolution ?? '5',
        body.model,
      );
    } catch (err) {
      this.logger.error(`Analysis failed: ${(err as Error).message}`);
      throw new HttpException(
        `AI analysis failed: ${(err as Error).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('ensure')
  @UseGuards(OptionalJwtGuard)
  @ApiOperation({ summary: 'Ensure AI analysis exists for signal or alarm candle' })
  @ApiBody({ type: AiEnsureRequestDto })
  async ensure(
    @Request() req: { user?: { id: number } },
    @Body() body: AiEnsureRequestDto,
  ) {
    if (!body.resolution) {
      throw new HttpException('resolution is required', HttpStatus.BAD_REQUEST);
    }
    if (body.signalId == null && !body.candleTime) {
      throw new HttpException(
        'signalId or candleTime is required',
        HttpStatus.BAD_REQUEST,
      );
    }

    try {
      return await this.aiService.ensure({
        symbol: body.symbol ?? 'btc_usdt',
        resolution: body.resolution,
        signalType: body.signalType,
        price: body.price,
        signalId: body.signalId,
        candleTime: body.candleTime,
        model: body.model,
        userId: req.user?.id,
      });
    } catch (err) {
      const msg = (err as Error).message;
      this.logger.error(`Ensure failed: ${msg}`);
      if (
        msg.includes('OPENROUTER_API_KEY') ||
        msg.includes('AI API key') ||
        msg.includes('DEEPSEEK_API_KEY')
      ) {
        throw new HttpException(msg, HttpStatus.SERVICE_UNAVAILABLE);
      }
      if (msg.includes('توکن') || msg.includes('credit') || msg.includes('موجودی')) {
        throw new HttpException(msg, HttpStatus.PAYMENT_REQUIRED);
      }
      throw new HttpException(
        `AI ensure failed: ${msg}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('by-signal/:signalId')
  @ApiOperation({ summary: 'Get latest AI analysis for an autotrade signal id' })
  @ApiParam({ name: 'signalId', example: '42' })
  async bySignal(@Param('signalId') signalId: string) {
    const id = parseInt(signalId, 10);
    if (!Number.isFinite(id)) {
      throw new HttpException('Invalid signalId', HttpStatus.BAD_REQUEST);
    }
    const result = await this.aiService.findBySignalId(id);
    if (!result) {
      throw new HttpException('No AI analysis for this signal', HttpStatus.NOT_FOUND);
    }
    return result;
  }

  @Post('chat')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'AI Copilot chat — multi-turn Redis memory + live market/news + wallet/Lean MCP',
  })
  @ApiBody({ type: AiChatRequestDto })
  async chat(
    @Request() req: { user?: import('../user/user.entity').User },
    @Body() body: AiChatRequestDto,
  ) {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'AI API key is not configured (set OPENROUTER_API_KEY or DEEPSEEK_API_KEY)',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      const result = await this.aiService.copilotChat({
        message: body.message,
        symbol: body.symbol ?? 'btc_usdt',
        resolution: body.resolution ?? '5',
        model: body.model,
        maxTokens: body.maxTokens,
        sessionId: body.sessionId,
        locale: body.locale,
        reset: Boolean(body.reset),
        user: req.user ?? null,
      });
      // Backward-compatible fields for older clients
      return {
        ...result,
        response: result.reply,
        authenticated: Boolean(req.user?.id),
      };
    } catch (err) {
      this.logger.error(`Chat failed: ${(err as Error).message}`);
      throw new HttpException(
        `AI chat failed: ${(err as Error).message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  @Post('positions/review')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Position AI — review open positions + portfolio risk narrative',
  })
  async positionsReview(
    @Request() req: { user: import('../user/user.entity').User },
    @Body() body?: { locale?: string },
  ) {
    try {
      return await this.aiService.reviewPositionsAi({
        user: req.user,
        locale: body?.locale,
      });
    } catch (err) {
      this.logger.error(`Position review failed: ${(err as Error).message}`);
      throw new HttpException(
        `Position review failed: ${(err as Error).message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  @Post('portfolio/intelligence')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Portfolio Intelligence — LLM summary / risk / diversification / suggestions',
  })
  portfolioIntelligence(
    @Request() req: { user: import('../user/user.entity').User },
    @Body() body?: { locale?: string },
  ) {
    return this.portfolioAi.analyze({
      user: req.user,
      locale: body?.locale ?? 'fa',
    });
  }

  @Post('trader')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'AI Trader — NL instruction → validate → risk → DEMO order (confirm + optional TOTP)',
  })
  @ApiBody({ type: AiTraderDto })
  trader(
    @Request() req: { user: import('../user/user.entity').User },
    @Body() body: AiTraderDto & { totpCode?: string },
  ) {
    return this.aiTrader.execute({
      user: req.user,
      instruction: body.instruction,
      confirm: Boolean(body.confirm),
      accountId: body.accountId,
      totpCode: body.totpCode,
    });
  }

  @Post('knowledge/upsert')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: upsert articles/guides/rules into Qdrant RAG' })
  async knowledgeUpsert(
    @Body()
    body: {
      docs: Array<{
        title: string;
        body: string;
        locale?: 'fa' | 'en' | 'both';
        tags?: string[];
      }>;
    },
  ) {
    const docs = Array.isArray(body?.docs) ? body.docs : [];
    if (!docs.length) {
      throw new HttpException('docs[] required', HttpStatus.BAD_REQUEST);
    }
    const upserted = await this.aiService.upsertKnowledgeDocs(docs);
    return { upserted };
  }

  @Get('models/router')
  @ApiOperation({ summary: 'Multi-model router catalog (task → model)' })
  modelRouterCatalog() {
    return this.modelRouter.catalog();
  }

  @Post('knowledge/ingest-news')
  @ApiOperation({ summary: 'Ingest latest news (+ guides) into Qdrant RAG' })
  async ingestNews(@Body() body?: { limit?: number }) {
    const guides = await this.newsRag.seedGuides();
    const news = await this.newsRag.ingestLatestNews(body?.limit ?? 40);
    return { guides, ...news };
  }

  @Get('copilot/bootstrap')
  @ApiOperation({
    summary: 'AI Copilot bootstrap — greeting, suggestion chips, AI cards',
  })
  async copilotBootstrap(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
    @Query('locale') locale?: string,
    @Query('sessionId') sessionId?: string,
  ) {
    return this.aiService.copilotBootstrap({
      symbol: symbol ?? 'btc_usdt',
      resolution: resolution ?? '5',
      locale,
      sessionId,
    });
  }

  @Get('mcp/tools')
  @ApiOperation({ summary: 'List MCP tools available to the AI Gateway' })
  listMcpTools() {
    return { tools: this.aiService.listMcpTools() };
  }

  @Post('mcp/call')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invoke an MCP tool (auth required for wallet tools)' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        arguments: { type: 'object' },
      },
      required: ['name'],
    },
  })
  callMcpTool(
    @Request() req: { user?: import('../user/user.entity').User },
    @Body() body: { name: string; arguments?: Record<string, unknown> },
  ) {
    return this.aiService.callMcpTool(
      body.name,
      body.arguments ?? {},
      req.user ?? null,
    );
  }

  @Get('knowledge/status')
  @ApiOperation({ summary: 'Qdrant / RAG knowledge status' })
  knowledgeStatus() {
    return this.aiService.knowledgeStatus();
  }

  @Post('knowledge/seed')
  @ApiOperation({ summary: 'Seed / re-index FAQ docs into Qdrant' })
  seedKnowledge(@Body() body?: { force?: boolean }) {
    return this.aiService.seedKnowledge(Boolean(body?.force));
  }

  @Post('knowledge/search')
  @ApiOperation({ summary: 'Semantic search over knowledge base' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'number' },
      },
      required: ['query'],
    },
  })
  searchKnowledge(@Body() body: { query: string; limit?: number }) {
    return this.aiService.searchKnowledge(body.query, body.limit);
  }

  @Post('desk-strategy')
  @ApiOperation({
    summary: 'Futures desk AI Strategy pack (OpenRouter / DeepSeek)',
  })
  @ApiBody({ type: AiDeskStrategyRequestDto })
  async deskStrategy(@Body() body: AiDeskStrategyRequestDto) {
    try {
      return await this.aiService.deskStrategies({
        symbol: body.symbol,
        markPrice: body.markPrice,
        change24hPct: body.change24hPct,
        high24h: body.high24h,
        low24h: body.low24h,
        model: body.model,
      });
    } catch (err) {
      this.logger.error(`Desk strategy failed: ${(err as Error).message}`);
      throw new HttpException(
        `AI desk strategy failed: ${(err as Error).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('latest')
  @ApiOperation({ summary: 'Get latest AI analysis' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  async getLatest(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
  ) {
    const result = await this.aiService.getLatest(
      symbol ?? 'btc_usdt',
      resolution ?? '5',
    );

    if (!result) {
      throw new HttpException(
        'No AI analysis found. Run POST /ai/analyze first.',
        HttpStatus.NOT_FOUND,
      );
    }

    return result;
  }

  @Get('history')
  @ApiOperation({ summary: 'Get AI analysis history' })
  @ApiQuery({ name: 'symbol', required: false, example: 'btc_usdt' })
  @ApiQuery({ name: 'resolution', required: false, example: '5' })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  async getHistory(
    @Query('symbol') symbol?: string,
    @Query('resolution') resolution?: string,
    @Query('limit') limit?: string,
  ) {
    return this.aiService.getHistory(
      symbol ?? 'btc_usdt',
      resolution ?? '5',
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @Get('models')
  @ApiOperation({ summary: 'List available AI models' })
  async listModels() {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'AI API key is not configured (set DEEPSEEK_API_KEY)',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.openRouter.listModels();
  }

  @Get('status')
  @ApiOperation({ summary: 'Check AI module status' })
  getStatus() {
    return {
      configured: this.openRouter.isConfigured,
      model: this.openRouter.model,
      provider: this.openRouter.providerName,
      knowledge: this.aiService.knowledgeStatus(),
      mcpTools: this.aiService.listMcpTools().map((t) => t.function.name),
    };
  }
}
