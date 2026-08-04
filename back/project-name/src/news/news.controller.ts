import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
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
import { NewsService } from './news.service';
import { ListNewsQueryDto } from './dto/list-news.query.dto';

@ApiTags('news')
@Controller('news')
export class NewsController {
  constructor(private readonly news: NewsService) {}

  @Get()
  @ApiOperation({ summary: 'List news with filters' })
  list(@Query() query: ListNewsQueryDto) {
    return this.news.list(query);
  }

  @Get('latest')
  @ApiOperation({ summary: 'Latest news articles' })
  latest(@Query('limit') limit?: string) {
    return this.news.latest(limit ? Number(limit) : 20);
  }

  @Get('trending')
  @ApiOperation({ summary: 'High-importance news (48h)' })
  trending(@Query('limit') limit?: string) {
    return this.news.trending(limit ? Number(limit) : 20);
  }

  @Get('crypto')
  @ApiOperation({ summary: 'Crypto news' })
  crypto(@Query('limit') limit?: string) {
    return this.news.byCategory('crypto', limit ? Number(limit) : 30);
  }

  @Get('forex')
  @ApiOperation({ summary: 'Forex news' })
  forex(@Query('limit') limit?: string) {
    return this.news.byCategory('forex', limit ? Number(limit) : 30);
  }

  @Get('stocks')
  @ApiOperation({ summary: 'Stocks news' })
  stocks(@Query('limit') limit?: string) {
    return this.news.byCategory('stocks', limit ? Number(limit) : 30);
  }

  @Get('sources')
  @ApiOperation({ summary: 'Configured news sources' })
  sources() {
    return this.news.listSources();
  }

  @Post('ingest')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('super_admin', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: run RSS + sentiment ingest now' })
  ingest() {
    return this.news.ingestNow();
  }

  @Get(':id')
  @ApiOperation({ summary: 'News article by id' })
  byId(@Param('id', ParseIntPipe) id: number) {
    return this.news.getById(id);
  }
}
