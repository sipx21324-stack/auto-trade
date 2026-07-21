import { Module } from '@nestjs/common';
import { DerafeedService } from './derafeed.service';
import { DerafeedController } from './derafeed.controller';
import { DerafeedGateway } from './derafeed.gateway';

@Module({
  providers: [DerafeedService, DerafeedGateway],
  controllers: [DerafeedController],
  exports: [DerafeedService, DerafeedGateway],
})
export class DerafeedModule {}