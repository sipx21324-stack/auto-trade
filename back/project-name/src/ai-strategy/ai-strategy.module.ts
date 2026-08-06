import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { AccountModule } from '../account/account.module';
import { AiModule } from '../ai/ai.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { NewsModule } from '../news/news.module';
import { PositionModule } from '../position/position.module';
import { ToobitModule } from '../toobit/toobit.module';
import { ScannerModule } from '../scanner/scanner.module';
import { QuantModule } from '../quant/quant.module';
import { LeanModule } from '../lean/lean.module';
import { User } from '../user/user.entity';
import { AiStrategyTemplate } from './entities/ai-strategy-template.entity';
import { AiStrategyInstance } from './entities/ai-strategy-instance.entity';
import {
  AiStrategyEvent,
  AiStrategyEventSource,
  AiStrategyTriggerLog,
} from './entities/ai-strategy-events.entity';
import { AiStrategyController } from './ai-strategy.controller';
import { AiStrategyService } from './ai-strategy.service';
import { AiStrategyEventsService } from './ai-strategy-events.service';
import { AiStrategyRunnerService } from './ai-strategy-runner.service';
import { AiStrategySeedService } from './ai-strategy-seed.service';
import { AiStrategyContextService } from './ai-strategy-context.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AiStrategyTemplate,
      AiStrategyInstance,
      AiStrategyEvent,
      AiStrategyEventSource,
      AiStrategyTriggerLog,
      User,
    ]),
    AuthModule,
    AccountModule,
    forwardRef(() => AiModule),
    forwardRef(() => MarketplaceModule),
    forwardRef(() => NewsModule),
    forwardRef(() => PositionModule),
    forwardRef(() => ToobitModule),
    forwardRef(() => ScannerModule),
    forwardRef(() => QuantModule),
    forwardRef(() => LeanModule),
  ],
  controllers: [AiStrategyController],
  providers: [
    AiStrategyService,
    AiStrategyContextService,
    AiStrategyEventsService,
    AiStrategyRunnerService,
    AiStrategySeedService,
  ],
  exports: [AiStrategyService, AiStrategyEventsService, AiStrategyContextService],
})
export class AiStrategyModule {}
