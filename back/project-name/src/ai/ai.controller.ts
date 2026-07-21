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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery, ApiBody, ApiParam } from '@nestjs/swagger';
import { AiService } from './ai.service';
import { OpenRouterService } from './openrouter.service';
import {
  AiChatRequestDto,
  AiAnalysisRequestDto,
  AiEnsureRequestDto,
} from './dto/ai.dto';

@ApiTags('ai')
@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly aiService: AiService,
    private readonly openRouter: OpenRouterService,
  ) {}

  /**
   * POST /ai/analyze
   * Run a full AI analysis: quant snapshot → OpenRouter → parsed result.
   */
  @Post('analyze')
  @ApiOperation({ summary: 'Run full AI trading analysis' })
  @ApiBody({ type: AiAnalysisRequestDto })
  async analyze(@Body() body: AiAnalysisRequestDto) {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'OPENROUTER_API_KEY is not configured',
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

  /**
   * POST /ai/ensure
   * Shared analysis for alarm / ACTIVE signal — DB first, else OpenRouter once.
   */
  @Post('ensure')
  @ApiOperation({ summary: 'Ensure AI analysis exists for signal or alarm candle' })
  @ApiBody({ type: AiEnsureRequestDto })
  async ensure(@Body() body: AiEnsureRequestDto) {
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
      });
    } catch (err) {
      const msg = (err as Error).message;
      this.logger.error(`Ensure failed: ${msg}`);
      if (msg.includes('OPENROUTER_API_KEY')) {
        throw new HttpException(msg, HttpStatus.SERVICE_UNAVAILABLE);
      }
      throw new HttpException(
        `AI ensure failed: ${msg}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * GET /ai/by-signal/:signalId
   */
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

  /**
   * POST /ai/chat
   * Free-form chat with AI using quant context.
   */
  @Post('chat')
  @ApiOperation({ summary: 'Chat with AI using quant market context' })
  @ApiBody({ type: AiChatRequestDto })
  async chat(@Body() body: AiChatRequestDto) {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'OPENROUTER_API_KEY is not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    try {
      return await this.aiService.chat(
        body.message,
        body.symbol ?? 'btc_usdt',
        body.resolution ?? '5',
        body.model,
        body.maxTokens,
      );
    } catch (err) {
      this.logger.error(`Chat failed: ${(err as Error).message}`);
      throw new HttpException(
        `AI chat failed: ${(err as Error).message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * GET /ai/latest
   * Get the latest AI analysis from DB.
   */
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

  /**
   * GET /ai/history
   * Get AI analysis history (paginated).
   */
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

  /**
   * GET /ai/models
   * List available OpenRouter models.
   */
  @Get('models')
  @ApiOperation({ summary: 'List available OpenRouter models' })
  async listModels() {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'OPENROUTER_API_KEY is not configured',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.openRouter.listModels();
  }

  /**
   * GET /ai/status
   * Check if AI module is configured and ready.
   */
  @Get('status')
  @ApiOperation({ summary: 'Check AI module status' })
  getStatus() {
    return {
      configured: this.openRouter.isConfigured,
      model: this.openRouter.model,
      provider: 'openrouter',
    };
  }
}
