import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { OpenRouterService } from './openrouter.service';
import { AiCreditsService } from './ai-credits.service';
import { AiAnalysis } from './ai-analysis.entity';
import { AiPayment } from './ai-payment.entity';
import { QuantModule } from '../quant/quant.module';
import { User } from '../user/user.entity';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AiAnalysis, AiPayment, User]),
    QuantModule,
    AuthModule,
  ],
  controllers: [AiController],
  providers: [AiService, OpenRouterService, AiCreditsService],
  exports: [AiService, OpenRouterService, AiCreditsService],
})
export class AiModule {}
