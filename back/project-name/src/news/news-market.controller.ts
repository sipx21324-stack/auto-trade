import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { NewsService } from './news.service';

@ApiTags('news')
@Controller()
export class NewsMarketController {
  constructor(private readonly news: NewsService) {}

  @Get('fear-greed')
  @ApiOperation({ summary: 'Latest Fear & Greed + market snapshot' })
  fearGreed() {
    return this.news.fearGreed();
  }

  @Get('economic-calendar')
  @ApiOperation({ summary: 'Economic calendar (scaffold)' })
  calendar(@Query('days') days?: string) {
    return this.news.economicCalendar(days ? Number(days) : 7);
  }
}
