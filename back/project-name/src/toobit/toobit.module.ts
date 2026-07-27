import { Module, forwardRef } from '@nestjs/common';
import { ToobitService } from './toobit.service';
import { ToobitController } from './toobit.controller';
import { ToobitMarketController } from './toobit-market.controller';
import { WalletModule } from '../wallet/wallet.module';
import { AccountModule } from '../account/account.module';

@Module({
  imports: [forwardRef(() => WalletModule), AccountModule],
  providers: [ToobitService],
  controllers: [ToobitController, ToobitMarketController],
  exports: [ToobitService],
})
export class ToobitModule {}
