import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HdWalletService } from '../../wallet/hd-wallet.service';
import { AaveSupplyAdapter } from './aave-supply.adapter';

/** USDT on Ethereum → Aave V3 supply */
@Injectable()
export class UsdtAaveAdapter extends AaveSupplyAdapter {
  readonly key = 'usdt-aave' as const;
  readonly asset = 'USDT';
  protected readonly tokenAddress =
    '0xdAC17F958D2ee523a2206206994597C13D831ec7';
  protected readonly decimals = 6;
  protected readonly defaultApr = 4.5;
  protected readonly aprEnvKey = 'STAKING_USDT_AAVE_APR';

  constructor(config: ConfigService, hd: HdWalletService) {
    super(config, hd, UsdtAaveAdapter.name);
  }
}
