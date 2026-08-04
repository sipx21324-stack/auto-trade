import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { OpenRouterService } from '../ai/openrouter.service';
import { NewsArticle } from './entities/news-article.entity';
import { NewsSource } from './entities/news-source.entity';
import { MarketSentiment } from './entities/market-sentiment.entity';
import { EconomicEvent } from './entities/economic-event.entity';
import { NewsService } from './news.service';
import { NewsController } from './news.controller';
import { NewsMarketController } from './news-market.controller';
import { RssIngestService } from './ingest/rss.ingest.service';
import { SentimentIngestService } from './ingest/sentiment.ingest.service';
import { NewsAiEnrichService } from './ingest/news-ai.enrich.service';
import { NewsRssJob } from './jobs/news-rss.job';
import { NewsSentimentJob } from './jobs/news-sentiment.job';
import { NewsAiJob } from './jobs/news-ai.job';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NewsArticle,
      NewsSource,
      MarketSentiment,
      EconomicEvent,
    ]),
    AuthModule,
  ],
  controllers: [NewsController, NewsMarketController],
  providers: [
    // Only the LLM client — avoid pulling AiService → Redis/Quant into news.
    OpenRouterService,
    NewsService,
    RssIngestService,
    SentimentIngestService,
    NewsAiEnrichService,
    NewsRssJob,
    NewsSentimentJob,
    NewsAiJob,
  ],
  exports: [NewsService],
})
export class NewsModule {}
