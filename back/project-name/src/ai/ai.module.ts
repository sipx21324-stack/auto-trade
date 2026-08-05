import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { OpenRouterService } from './openrouter.service';
import { AiCreditsService } from './ai-credits.service';
import { ModelRouterService } from './model-router.service';
import { PortfolioIntelligenceService } from './portfolio-intelligence.service';
import { AiTraderService } from './ai-trader.service';
import { AiAnalysis } from './ai-analysis.entity';
import { AiPayment } from './ai-payment.entity';
import { QuantModule } from '../quant/quant.module';
import { User } from '../user/user.entity';
import { AuthModule } from '../auth/auth.module';
import { NewsModule } from '../news/news.module';
import { AccountModule } from '../account/account.module';
import { PositionModule } from '../position/position.module';
import { IntelligenceModule } from '../intelligence/intelligence.module';
import { LeanModule } from '../lean/lean.module';
import { MarketplaceModule } from '../marketplace/marketplace.module';
import { QdrantService } from './vector/qdrant.service';
import { EmbeddingService } from './vector/embedding.service';
import { KnowledgeService } from './vector/knowledge.service';
import { NewsRagService } from './vector/news-rag.service';
import { McpToolsService } from './mcp/mcp-tools.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([AiAnalysis, AiPayment, User]),
    QuantModule,
    AuthModule,
    forwardRef(() => AccountModule),
    forwardRef(() => PositionModule),
    forwardRef(() => IntelligenceModule),
    forwardRef(() => NewsModule),
    forwardRef(() => LeanModule),
    forwardRef(() => MarketplaceModule),
  ],
  controllers: [AiController],
  providers: [
    AiService,
    OpenRouterService,
    AiCreditsService,
    ModelRouterService,
    PortfolioIntelligenceService,
    AiTraderService,
    QdrantService,
    EmbeddingService,
    KnowledgeService,
    NewsRagService,
    McpToolsService,
  ],
  exports: [
    AiService,
    OpenRouterService,
    AiCreditsService,
    KnowledgeService,
    McpToolsService,
    ModelRouterService,
    PortfolioIntelligenceService,
    AiTraderService,
    NewsRagService,
  ],
})
export class AiModule {}
