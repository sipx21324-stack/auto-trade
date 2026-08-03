import { Module } from '@nestjs/common';
import { BitpinService } from './bitpin.service';
import { BitpinController } from './bitpin.controller';

@Module({
  controllers: [BitpinController],
  providers: [BitpinService],
  exports: [BitpinService],
})
export class BitpinModule {}
