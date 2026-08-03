import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { BitpinService } from './bitpin.service';

@ApiTags('bitpin')
@Controller('bitpin')
export class BitpinController {
  constructor(private readonly bitpin: BitpinService) {}

  @Get('usdt-toman')
  @ApiOperation({
    summary: 'Live USDT → تومان quote from Bitpin (with cache/fallback)',
  })
  usdtToman(@Query('force') force?: string) {
    return this.bitpin.getUsdtTomanQuote({
      force: force === '1' || force === 'true',
    });
  }

  @Get('fx-board')
  @ApiOperation({
    summary: 'USDT / EUR / GBP → تومان board (Bitpin USDT + FX crosses)',
  })
  fxBoard(@Query('force') force?: string) {
    return this.bitpin.getFxBoard({
      force: force === '1' || force === 'true',
    });
  }

  @Get('status')
  @ApiOperation({ summary: 'Bitpin API auth/config status' })
  status() {
    return this.bitpin.getAuthStatus();
  }
}
