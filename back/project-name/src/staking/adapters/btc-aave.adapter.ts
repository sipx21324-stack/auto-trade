import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HdWalletService } from '../../wallet/hd-wallet.service';
import { AaveSupplyAdapter } from './aave-supply.adapter';

/** WBTC on Ethereum → Aave V3 supply (Bitcoin exposure) */
@Injectable()
export class BtcAaveAdapter extends AaveSupplyAdapter {
  readonly key = 'btc-aave' as const;
  readonly asset = 'BTC';
  protected readonly tokenAddress =
    '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'; // WBTC
  protected readonly decimals = 8;
  protected readonly defaultApr = 0.8;
  protected readonly aprEnvKey = 'STAKING_BTC_AAVE_APR';

  constructor(config: ConfigService, hd: HdWalletService) {
    super(config, hd, BtcAaveAdapter.name);
  }
}
