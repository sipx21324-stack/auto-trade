import { Global, Module, forwardRef } from '@nestjs/common';
import { TelegramService } from './telegram.service';
import { AuthModule } from '../auth/auth.module';

@Global()
@Module({
  imports: [forwardRef(() => AuthModule)],
  providers: [TelegramService],
  exports: [TelegramService],
})
export class TelegramModule {}
