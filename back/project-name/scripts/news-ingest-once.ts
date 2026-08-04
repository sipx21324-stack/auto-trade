/**
 * One-shot news ingest without HTTP auth.
 * Usage: npx ts-node -r tsconfig-paths/register scripts/news-ingest-once.ts
 *
 * Slim Nest context (NewsModule only) — avoids double-starting AppModule crons.
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NewsModule } from '../src/news/news.module';
import { NewsService } from '../src/news/news.service';
import { RedisModule } from '../src/redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    RedisModule,
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST ?? 'localhost',
      port: parseInt(process.env.POSTGRES_PORT ?? '5432', 10),
      username: process.env.POSTGRES_USER ?? 'autotrade',
      password: process.env.POSTGRES_PASSWORD ?? 'autotrade',
      database: process.env.POSTGRES_DB ?? 'autotrade',
      autoLoadEntities: true,
      synchronize: false,
    }),
    NewsModule,
  ],
})
class NewsIngestScriptModule {}

async function main() {
  process.env.NEWS_AI_ENABLED = process.env.NEWS_AI_ENABLED ?? 'false';
  const app = await NestFactory.createApplicationContext(
    NewsIngestScriptModule,
    { logger: ['error', 'warn', 'log'] },
  );
  try {
    const news = app.get(NewsService);
    const result = await news.ingestNow();
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
