import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LBankModule } from '../lbank/lbank.module';
import { AuthModule } from '../auth/auth.module';
import { AiModule } from '../ai/ai.module';
import { PositionModule } from '../position/position.module';
import { AccountModule } from '../account/account.module';
import { LeanRun } from './lean-run.entity';
import { LeanPipelineService } from './lean-pipeline.service';
import { LeanOptimizerService } from './lean-optimizer.service';
import { QuantAgentService } from './quant-agent.service';
import { LeanController } from './lean.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([LeanRun]),
    LBankModule,
    AuthModule,
    AccountModule,
    forwardRef(() => PositionModule),
    forwardRef(() => AiModule),
  ],
  controllers: [LeanController],
  providers: [LeanPipelineService, LeanOptimizerService, QuantAgentService],
  exports: [LeanPipelineService, LeanOptimizerService, QuantAgentService],
})
export class LeanModule {}
