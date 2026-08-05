import {
  Controller,
  Get,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../user/user.entity';
import { IntelligenceService } from './intelligence.service';

@ApiTags('intelligence')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('intelligence/me')
export class IntelligenceController {
  constructor(private readonly intel: IntelligenceService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Portfolio home summary cards' })
  summary(@Request() req: { user: User }) {
    return this.intel.getSummary(req.user.id);
  }

  @Get('performance')
  @ApiOperation({ summary: 'Equity / drawdown / growth curves' })
  performance(@Request() req: { user: User }) {
    return this.intel.getPerformance(req.user.id);
  }

  @Get('assets')
  @ApiOperation({ summary: 'Asset allocation breakdown' })
  assets(@Request() req: { user: User }) {
    return this.intel.getAssets(req.user.id);
  }

  @Get('positions')
  @ApiOperation({ summary: 'Positions list with filters' })
  positions(
    @Request() req: { user: User },
    @Query('status') status?: string,
    @Query('symbol') symbol?: string,
    @Query('limit') limit?: string,
  ) {
    return this.intel.getPositions(req.user.id, {
      status: status ?? 'all',
      symbol,
      limit: limit ? Number(limit) : 100,
    });
  }

  @Get('risk')
  @ApiOperation({ summary: 'Risk center metrics' })
  risk(@Request() req: { user: User }) {
    return this.intel.getRisk(req.user.id);
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Profit breakdown analytics' })
  analytics(@Request() req: { user: User }) {
    return this.intel.getAnalytics(req.user.id);
  }

  @Get('agents')
  @ApiOperation({ summary: 'AI / strategy agent performance' })
  agents(@Request() req: { user: User }) {
    return this.intel.getAgents(req.user.id);
  }

  @Get('insights')
  @ApiOperation({ summary: 'Rule-based AI insights' })
  insights(@Request() req: { user: User }) {
    return this.intel.getInsights(req.user.id);
  }

  @Get('portfolio-ai')
  @ApiOperation({
    summary: 'Alias hint — use POST /ai/portfolio/intelligence for LLM portfolio',
  })
  portfolioAiHint() {
    return {
      endpoint: 'POST /ai/portfolio/intelligence',
      note: 'LLM Portfolio Intelligence (summary, risk, diversification, suggestions)',
    };
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Daily PnL calendar' })
  calendar(
    @Request() req: { user: User },
    @Query('months') months?: string,
  ) {
    return this.intel.getCalendar(req.user.id, months ? Number(months) : 3);
  }

  @Get('statistics')
  @ApiOperation({ summary: 'Core trading statistics' })
  statistics(@Request() req: { user: User }) {
    return this.intel.getStatistics(req.user.id);
  }
}
