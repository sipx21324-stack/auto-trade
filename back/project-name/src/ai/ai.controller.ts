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
import {
  AiChatRequestDto,
  AiAnalysisRequestDto,
  AiEnsureRequestDto,
  AiDeskStrategyRequestDto,
} from './dto/ai.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { IsString } from 'class-validator';

class ChargeCreditsDto {
  @IsString()
  packageId: string;
}

@ApiTags('ai')
@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly aiService: AiService,
    private readonly openRouter: OpenRouterService,
    private readonly credits: AiCreditsService,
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
  @ApiOperation({ summary: 'Chat with AI using quant market context' })
  @ApiBody({ type: AiChatRequestDto })
  async chat(@Body() body: AiChatRequestDto) {
    if (!this.openRouter.isConfigured) {
      throw new HttpException(
        'AI API key is not configured (set DEEPSEEK_API_KEY)',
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
    };
  }
}
