import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { NobitexService } from './nobitex.service';

@ApiTags('nobitex')
@Controller('nobitex')
export class NobitexController {
  constructor(private readonly nobitex: NobitexService) {}

  @Get('usdt-toman')
  @ApiOperation({
    summary: 'Live USDT → تومان quote from Nobitex (with cache/fallback)',
  })
  usdtToman(@Query('force') force?: string) {
    return this.nobitex.getUsdtTomanQuote({
      force: force === '1' || force === 'true',
    });
  }
}
