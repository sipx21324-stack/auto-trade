import { Module } from '@nestjs/common';
import { NobitexService } from './nobitex.service';
import { NobitexController } from './nobitex.controller';

@Module({
  controllers: [NobitexController],
  providers: [NobitexService],
  exports: [NobitexService],
})
export class NobitexModule {}
