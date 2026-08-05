import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtGuard } from '../auth/guards/optional-jwt.guard';
import { User } from '../user/user.entity';
import { LeanPipelineService } from './lean-pipeline.service';
import { LeanOptimizerService } from './lean-optimizer.service';
import { QuantAgentService } from './quant-agent.service';

class LeanPipelineDto {
  @IsString()
  prompt: string;

  @IsOptional()
  @IsString()
  symbol?: string;
}

class QuantAgentDto {
  @IsString()
  prompt: string;

  @IsOptional()
  @IsString()
  symbol?: string;

  @IsOptional()
  @IsBoolean()
  deployDemo?: boolean;

  @IsOptional()
  @IsString()
  locale?: string;
}

@ApiTags('lean')
@Controller('lean')
export class LeanController {
  constructor(
    private readonly pipeline: LeanPipelineService,
    private readonly optimizer: LeanOptimizerService,
    private readonly quantAgent: QuantAgentService,
  ) {}

  @Post('pipeline')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Lean Engine v1: AI Generate Strategy → Backtest → AI Review (paper-ready)',
  })
  @ApiBody({ type: LeanPipelineDto })
  runPipeline(
    @Request() req: { user?: { id: number } },
    @Body() body: LeanPipelineDto,
  ) {
    return this.pipeline.runPipeline({
      prompt: body.prompt,
      symbol: body.symbol ?? 'btc_usdt',
      userId: req.user?.id ?? null,
    });
  }

  @Post('optimize')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'AI Optimizer: iterate Lean backtests until best version',
  })
  optimize(
    @Request() req: { user?: { id: number } },
    @Body() body: LeanPipelineDto & { maxIterations?: number },
  ) {
    return this.optimizer.optimize({
      prompt: body.prompt,
      symbol: body.symbol ?? 'btc_usdt',
      userId: req.user?.id ?? null,
      maxIterations: body.maxIterations,
    });
  }

  @Post('quant-agent')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Quant Agent: strategy → optimize → Monte Carlo → walk-forward → AI report → optional demo deploy',
  })
  @ApiBody({ type: QuantAgentDto })
  quant(
    @Request() req: { user?: User },
    @Body() body: QuantAgentDto,
  ) {
    return this.quantAgent.run({
      prompt: body.prompt,
      symbol: body.symbol ?? 'btc_usdt',
      user: req.user ?? null,
      deployDemo: Boolean(body.deployDemo),
      locale: body.locale,
    });
  }

  @Post('deploy-demo')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deploy a strategy spec to demo paper trading' })
  async deployDemo(
    @Request() req: { user: User },
    @Body() body: { runId?: number; prompt?: string; symbol?: string },
  ) {
    if (body.runId) {
      const run = await this.pipeline.getRun(body.runId);
      if (!run?.spec) return { ok: false, detail: 'run not found' };
      return this.quantAgent.deployDemo(
        req.user,
        run.spec as unknown as import('./lean.types').LeanStrategySpec,
      );
    }
    const pipe = await this.pipeline.runPipeline({
      prompt: body.prompt || 'deploy demo',
      symbol: body.symbol || 'btc_usdt',
      userId: req.user.id,
    });
    return this.quantAgent.deployDemo(req.user, pipe.spec);
  }

  @Get('runs')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List Lean backtest runs for current user' })
  list(
    @Request() req: { user: { id: number } },
    @Query('limit') limit?: string,
  ) {
    return this.pipeline.listRuns(req.user.id, Number(limit ?? 20));
  }

  @Get('runs/:id')
  @UseGuards(OptionalJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get a Lean run by id' })
  get(@Param('id', ParseIntPipe) id: number) {
    return this.pipeline.getRun(id);
  }
}
