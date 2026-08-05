import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ScannerService } from './scanner.service';

@ApiTags('scanner')
@Controller('scanner')
export class ScannerController {
  constructor(private readonly scanner: ScannerService) {}

  @Get('categories')
  @ApiOperation({ summary: 'Market Scanner AI category catalog' })
  categories() {
    return { categories: this.scanner.categories() };
  }

  @Get('markets')
  @ApiOperation({
    summary: 'Run Market Scanner AI (rule engine + optional AI scores)',
  })
  markets(
    @Query('category') category?: string,
    @Query('limit') limit?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('q') q?: string,
    @Query('enrichAi') enrichAi?: string,
  ) {
    return this.scanner.scan({
      category,
      limit: limit != null ? Number(limit) : undefined,
      page: page != null ? Number(page) : undefined,
      pageSize: pageSize != null ? Number(pageSize) : undefined,
      q,
      enrichAi: enrichAi !== '0' && enrichAi !== 'false',
    });
  }

  @Post('explain')
  @ApiOperation({ summary: 'Explain why a symbol is in the scanner' })
  explain(
    @Body()
    body: { symbol?: string; lang?: 'fa' | 'en' },
  ) {
    const symbol = String(body?.symbol ?? '').trim();
    if (!symbol) throw new BadRequestException('symbol required');
    return this.scanner.explain(symbol, body?.lang === 'en' ? 'en' : 'fa');
  }

  @Get('explain')
  @ApiOperation({ summary: 'Explain why a symbol is in the scanner (GET)' })
  explainGet(
    @Query('symbol') symbol?: string,
    @Query('lang') lang?: string,
  ) {
    const s = String(symbol ?? '').trim();
    if (!s) throw new BadRequestException('symbol required');
    return this.scanner.explain(s, lang === 'en' ? 'en' : 'fa');
  }
}
