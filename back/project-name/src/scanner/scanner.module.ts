import { Module, forwardRef } from '@nestjs/common';
import { ToobitModule } from '../toobit/toobit.module';
import { AiModule } from '../ai/ai.module';
import { ScannerController } from './scanner.controller';
import { ScannerService } from './scanner.service';

@Module({
  imports: [forwardRef(() => ToobitModule), forwardRef(() => AiModule)],
  controllers: [ScannerController],
  providers: [ScannerService],
  exports: [ScannerService],
})
export class ScannerModule {}
