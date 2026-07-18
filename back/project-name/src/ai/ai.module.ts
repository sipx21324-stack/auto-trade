import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { OpenRouterService } from './openrouter.service';
import { AiAnalysis } from './ai-analysis.entity';
import { QuantModule } from '../quant/quant.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AiAnalysis]),
    QuantModule,
  ],
  controllers: [AiController],
  providers: [AiService, OpenRouterService],
  exports: [AiService, OpenRouterService],
})
export class AiModule {}
