import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { type AxiosInstance } from 'axios';
import { Repository } from 'typeorm';
import { MarketSentiment } from '../entities/market-sentiment.entity';
import { NewsSource } from '../entities/news-source.entity';

const http: AxiosInstance = axios.create({
  timeout: 20_000,
  proxy: false,
  validateStatus: () => true,
  headers: {
    'User-Agent': 'CeloraxNewsBot/1.0',
    Accept: 'application/json',
  },
});

type FngResponse = {
  data?: Array<{ value: string; value_classification: string }>;
};

type CgGlobal = {
  data?: {
    market_cap_percentage?: { btc?: number; eth?: number };
    total_market_cap?: { usd?: number };
    total_volume?: { usd?: number };
  };
};

type CgTrending = {
  coins?: Array<{
    item?: { id: string; name: string; symbol: string; market_cap_rank?: number };
  }>;
};

@Injectable()
export class SentimentIngestService {
  private readonly logger = new Logger(SentimentIngestService.name);

  constructor(
    @InjectRepository(MarketSentiment)
    private readonly sentiment: Repository<MarketSentiment>,
    @InjectRepository(NewsSource)
    private readonly sources: Repository<NewsSource>,
  ) {}

  async ingest(): Promise<MarketSentiment | null> {
    const fng = await this.fetchFearGreed();
    const global = await this.fetchCoinGeckoGlobal();
    const trending = await this.fetchCoinGeckoTrending();

    if (!fng) {
      this.logger.warn('Fear & Greed fetch failed — skipping snapshot');
      return null;
    }

    const row = this.sentiment.create({
      fearGreed: fng.value,
      classification: fng.classification,
      btcDominance: global?.btcDominance ?? null,
      ethDominance: global?.ethDominance ?? null,
      totalMarketcap: global?.totalMarketcap ?? null,
      totalVolume24h: global?.totalVolume24h ?? null,
      trending: trending ?? null,
    });
    const saved = await this.sentiment.save(row);
    await this.touchSources(['alternative_me', 'coingecko']);
    this.logger.log(
      `Sentiment snapshot: F&G=${saved.fearGreed} (${saved.classification}) BTC.D=${saved.btcDominance ?? 'n/a'}%`,
    );
    return saved;
  }

  private async fetchFearGreed(): Promise<{
    value: number;
    classification: string;
  } | null> {
    try {
      const res = await http.get<FngResponse>(
        'https://api.alternative.me/fng/?limit=1',
      );
      const row = res.data?.data?.[0];
      if (!row) return null;
      const value = Number(row.value);
      if (!Number.isFinite(value)) return null;
      return {
        value: Math.round(value),
        classification: row.value_classification || 'Unknown',
      };
    } catch (err) {
      this.logger.warn(`F&G: ${(err as Error).message}`);
      return null;
    }
  }

  private async fetchCoinGeckoGlobal(): Promise<{
    btcDominance: number | null;
    ethDominance: number | null;
    totalMarketcap: number | null;
    totalVolume24h: number | null;
  } | null> {
    try {
      const res = await http.get<CgGlobal>(
        'https://api.coingecko.com/api/v3/global',
      );
      if (res.status >= 400) {
        this.logger.warn(`CoinGecko global HTTP ${res.status}`);
        return null;
      }
      const d = res.data?.data;
      return {
        btcDominance: d?.market_cap_percentage?.btc ?? null,
        ethDominance: d?.market_cap_percentage?.eth ?? null,
        totalMarketcap: d?.total_market_cap?.usd ?? null,
        totalVolume24h: d?.total_volume?.usd ?? null,
      };
    } catch (err) {
      this.logger.warn(`CoinGecko global: ${(err as Error).message}`);
      return null;
    }
  }

  private async fetchCoinGeckoTrending(): Promise<
    Array<{ id: string; name: string; symbol: string; rank?: number }> | null
  > {
    try {
      const res = await http.get<CgTrending>(
        'https://api.coingecko.com/api/v3/search/trending',
      );
      if (res.status >= 400) return null;
      const coins = (res.data?.coins ?? [])
        .map((c) => c.item)
        .filter(Boolean)
        .slice(0, 10)
        .map((item) => ({
          id: item!.id,
          name: item!.name,
          symbol: item!.symbol?.toUpperCase?.() ?? item!.symbol,
          rank: item!.market_cap_rank,
        }));
      return coins.length ? coins : null;
    } catch {
      return null;
    }
  }

  private async touchSources(codes: string[]) {
    for (const code of codes) {
      const src = await this.sources.findOne({ where: { code } });
      if (!src) continue;
      src.lastFetchedAt = new Date();
      src.lastError = null;
      await this.sources.save(src);
    }
  }
}
