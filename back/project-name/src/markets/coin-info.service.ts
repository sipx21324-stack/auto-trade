import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { type AxiosInstance } from 'axios';
import { Repository } from 'typeorm';
import { OpenRouterService } from '../ai/openrouter.service';
import { knownCoinGecko } from '../toobit/icon-enrich';
import { CoinInfo } from './coin-info.entity';
import { stripLeveragePrefix } from './symbol-normalize';

const http: AxiosInstance = axios.create({
  timeout: 20_000,
  proxy: false,
  validateStatus: () => true,
});

@Injectable()
export class CoinInfoService {
  private readonly logger = new Logger(CoinInfoService.name);
  private cgListCache: Array<{ id: string; symbol: string; name: string }> | null =
    null;
  private cgListAt = 0;

  constructor(
    @InjectRepository(CoinInfo)
    private readonly repo: Repository<CoinInfo>,
    private readonly ai: OpenRouterService,
  ) {}

  async getMany(bases: string[]): Promise<Map<string, CoinInfo>> {
    const keys = [...new Set(bases.map((b) => b.toUpperCase()).filter(Boolean))];
    if (!keys.length) return new Map();
    const rows = await this.repo
      .createQueryBuilder('c')
      .where('c.baseAsset IN (:...keys)', { keys })
      .getMany();
    return new Map(rows.map((r) => [r.baseAsset, r]));
  }

  async getOrCreate(baseAssetRaw: string): Promise<CoinInfo> {
    const baseAsset = stripLeveragePrefix(baseAssetRaw).toUpperCase();
    let row = await this.repo.findOne({ where: { baseAsset } });
    if (!row) {
      row = this.repo.create({
        baseAsset,
        name: null,
        iconUrl: null,
        shortTagline: null,
        description: null,
        descriptionFa: null,
        descriptionEn: null,
        website: null,
        whitepaperUrl: null,
        twitterUrl: null,
        telegramUrl: null,
        explorerUrl: null,
        coingeckoId: null,
        source: 'cdn',
        manualLock: false,
      });
      await this.repo.save(row);
    }
    return row;
  }

  /** Best-effort CDN fallback (may 404 — UI handles broken images). */
  cdnGuess(baseAsset: string): string | null {
    const id = stripLeveragePrefix(baseAsset).toLowerCase();
    if (!/^[a-z0-9]{2,20}$/.test(id)) return null;
    const alias: Record<string, string> = {
      xbt: 'btc',
      wbtc: 'btc',
      xi: 'x',
    };
    const slug = alias[id] ?? id;
    return `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${slug}.png`;
  }

  async enrichFromCoinGecko(baseAssetRaw: string): Promise<CoinInfo> {
    const row = await this.getOrCreate(baseAssetRaw);
    const known = knownCoinGecko(row.baseAsset);
    // Broken SpotHQ placeholders should always be replaceable.
    const brokenCdn =
      !!row.iconUrl && row.iconUrl.includes('cryptocurrency-icons');
    if (row.manualLock && row.iconUrl && !brokenCdn && !known) return row;

    const base = row.baseAsset;
    try {
      if (known) {
        row.coingeckoId = known.id;
        row.name = known.name;
        row.iconUrl = known.iconUrl;
        row.source = 'coingecko';
        if (brokenCdn) row.manualLock = false;
        await this.repo.save(row);
        return this.syncFundamentals(base);
      }
      const hit = await this.searchCoinGecko(base);
      if (hit) {
        row.coingeckoId = hit.id;
        row.name = hit.name;
        row.iconUrl = hit.large || hit.thumb || row.iconUrl;
        row.source = 'coingecko';
        if (brokenCdn) row.manualLock = false;
        await this.repo.save(row);
        return this.syncFundamentals(base);
      }
    } catch (err) {
      this.logger.warn(
        `CoinGecko enrich ${base}: ${(err as Error).message}`,
      );
    }

    // Do not persist unprobed SpotHQ CDN guesses — many 404 and break admin UI.
    return row;
  }

  /**
   * Pull BingX-style Coin Info fundamentals from CoinGecko /coins/{id}.
   */
  async syncFundamentals(baseAssetRaw: string): Promise<CoinInfo> {
    const row = await this.getOrCreate(baseAssetRaw);
    let id: string | null = row.coingeckoId?.trim() || null;
    if (!id) {
      const known = knownCoinGecko(row.baseAsset);
      id = known?.id ?? null;
      if (!id) {
        const hit = await this.searchCoinGecko(row.baseAsset);
        id = hit?.id ?? null;
        if (hit) {
          row.coingeckoId = hit.id;
          if (!row.name) row.name = hit.name;
          if (!row.iconUrl || row.iconUrl.includes('cryptocurrency-icons')) {
            row.iconUrl = hit.large || hit.thumb || row.iconUrl;
          }
        }
      } else {
        row.coingeckoId = id;
      }
    }
    if (!id) return this.repo.save(row);

    try {
      const url =
        `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}` +
        `?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false`;
      const res = await http.get(url, {
        headers: { Accept: 'application/json' },
      });
      if (res.status >= 400 || !res.data) {
        this.logger.warn(`CG fundamentals ${id}: HTTP ${res.status}`);
        return row;
      }
      const d = res.data as {
        name?: string;
        genesis_date?: string | null;
        market_cap_rank?: number | null;
        links?: {
          homepage?: string[];
          whitepaper?: string;
          twitter_screen_name?: string;
          telegram_channel_identifier?: string;
          blockchain_site?: string[];
        };
        market_data?: {
          market_cap?: { usd?: number };
          fully_diluted_valuation?: { usd?: number };
          market_cap_change_percentage_24h?: number;
          circulating_supply?: number;
          total_supply?: number;
          max_supply?: number;
          ath?: { usd?: number };
          atl?: { usd?: number };
          market_cap_rank?: number;
        };
        description?: { en?: string };
      };
      const md = d.market_data;
      if (d.name?.trim() && !row.name) row.name = d.name.trim();
      if (md?.market_cap_rank != null || d.market_cap_rank != null) {
        row.marketCapRank = Number(md?.market_cap_rank ?? d.market_cap_rank);
      }
      if (md?.market_cap?.usd != null) {
        row.circulatingMarketCap = Number(md.market_cap.usd);
      }
      if (md?.fully_diluted_valuation?.usd != null) {
        row.fullyDilutedMarketCap = Number(md.fully_diluted_valuation.usd);
      }
      // Dominance not always on coin endpoint — leave null unless present later
      if (md?.circulating_supply != null) {
        row.circulatingSupply = Number(md.circulating_supply);
      }
      if (md?.max_supply != null) row.maxSupply = Number(md.max_supply);
      if (md?.total_supply != null) row.totalSupply = Number(md.total_supply);
      if (md?.ath?.usd != null) row.ath = Number(md.ath.usd);
      if (md?.atl?.usd != null) row.atl = Number(md.atl.usd);
      if (d.genesis_date) {
        const g = new Date(d.genesis_date);
        if (!Number.isNaN(g.getTime())) row.genesisDate = g;
      }
      const home = d.links?.homepage?.find((u) => !!u?.trim());
      if (home && !row.website) row.website = home.trim();
      if (d.links?.whitepaper?.trim() && !row.whitepaperUrl) {
        row.whitepaperUrl = d.links.whitepaper.trim();
      }
      if (d.links?.twitter_screen_name && !row.twitterUrl) {
        row.twitterUrl = `https://x.com/${d.links.twitter_screen_name}`;
      }
      if (d.links?.telegram_channel_identifier && !row.telegramUrl) {
        row.telegramUrl = `https://t.me/${d.links.telegram_channel_identifier}`;
      }
      const explorers = (d.links?.blockchain_site ?? []).filter((u) =>
        Boolean(u?.trim()),
      );
      if (explorers[0] && !row.explorerUrl) row.explorerUrl = explorers[0]!.trim();
      if (
        d.description?.en?.trim() &&
        !row.descriptionEn &&
        !row.description
      ) {
        const plain = d.description.en
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 1200);
        if (plain) row.descriptionEn = plain;
      }
      row.fundamentalsSyncedAt = new Date();
      row.source = 'coingecko';
      await this.repo.save(row);
    } catch (err) {
      this.logger.warn(
        `CG fundamentals ${row.baseAsset}: ${(err as Error).message}`,
      );
    }
    return row;
  }

  /**
   * Batch-enrich missing icons via CoinGecko (rate-limited).
   */
  async enrichMissingIcons(limit = 40): Promise<{ updated: number }> {
    const missing = await this.repo
      .createQueryBuilder('c')
      .where('(c.iconUrl IS NULL OR c.iconUrl = :empty)', { empty: '' })
      .andWhere('c.manualLock = false')
      .take(limit)
      .getMany();

    // Also create stubs for bases that appear nowhere yet — caller passes bases.
    let updated = 0;
    for (const row of missing) {
      const before = row.iconUrl;
      await this.enrichFromCoinGecko(row.baseAsset);
      const after = await this.repo.findOne({
        where: { baseAsset: row.baseAsset },
      });
      if (after?.iconUrl && after.iconUrl !== before) updated++;
      await new Promise((r) => setTimeout(r, 350));
    }
    return { updated };
  }

  async ensureBases(bases: string[]): Promise<void> {
    for (const b of bases) {
      const base = stripLeveragePrefix(b).toUpperCase();
      if (!base) continue;
      const exists = await this.repo.exists({ where: { baseAsset: base } });
      if (!exists) {
        await this.repo.save(
          this.repo.create({
            baseAsset: base,
            iconUrl: this.cdnGuess(base),
            source: 'cdn',
          }),
        );
      }
    }
  }

  async aiComplete(baseAssetRaw: string): Promise<CoinInfo> {
    const row = await this.getOrCreate(baseAssetRaw);
    if (row.manualLock) return row;
    if (!this.ai.isConfigured) {
      this.logger.warn('AI not configured — skip coin AI complete');
      return row;
    }

    let res: { content: string };
    try {
      res = await this.ai.chat(
        [
          {
            role: 'system',
            content:
              'You are a crypto/TradFi market data assistant for an exchange. Return strict JSON only. Use real public URLs when known; otherwise null.',
          },
          {
            role: 'user',
            content: `Fill coin/asset info for base "${row.baseAsset}".
Return JSON:
{
  "name":"string",
  "shortTagline":"max 120 chars (Persian preferred)",
  "descriptionFa":"2-4 sentences in Persian (فارسی) for trading UI",
  "descriptionEn":"2-4 sentences English translation of the Persian text",
  "website":"https://... or null",
  "whitepaperUrl":"https://... or null",
  "twitterUrl":"https://x.com/... or null",
  "telegramUrl":"https://t.me/... or null",
  "explorerUrl":"https://... blockchain explorer or null",
  "coingeckoId":"id or null",
  "iconUrl":"https://coin-images.coingecko.com/... or null"
}
Prefer CoinGecko CDN for iconUrl. Leave unknown links as null.
Always fill BOTH descriptionFa and descriptionEn.`,
          },
        ],
        {
          maxTokens: 1200,
          temperature: 0.2,
          responseFormat: { type: 'json_object' },
        },
      );
    } catch (err) {
      this.logger.warn(
        `AI coin complete failed for ${row.baseAsset}: ${(err as Error).message}`,
      );
      throw err;
    }

    try {
      const parsed = JSON.parse(res.content) as {
        name?: string;
        shortTagline?: string;
        description?: string;
        descriptionFa?: string;
        descriptionEn?: string;
        website?: string | null;
        whitepaperUrl?: string | null;
        twitterUrl?: string | null;
        telegramUrl?: string | null;
        explorerUrl?: string | null;
        iconUrl?: string | null;
        coingeckoId?: string | null;
      };
      if (parsed.name?.trim() && !row.name) row.name = parsed.name.trim();
      if (parsed.shortTagline?.trim()) {
        row.shortTagline = parsed.shortTagline.trim().slice(0, 240);
      }
      const fa =
        parsed.descriptionFa?.trim() ||
        (parsed.description && /[\u0600-\u06FF]/.test(parsed.description)
          ? parsed.description.trim()
          : null);
      const en =
        parsed.descriptionEn?.trim() ||
        (parsed.description && !/[\u0600-\u06FF]/.test(parsed.description)
          ? parsed.description.trim()
          : null);
      if (fa) {
        row.descriptionFa = fa;
        row.description = fa; // primary UI copy = Persian
      }
      if (en) row.descriptionEn = en;
      if (!fa && parsed.description?.trim()) {
        row.description = parsed.description.trim();
      }
      if (parsed.website?.trim()) row.website = parsed.website.trim();
      if (parsed.whitepaperUrl?.trim()) {
        row.whitepaperUrl = parsed.whitepaperUrl.trim();
      }
      if (parsed.twitterUrl?.trim()) row.twitterUrl = parsed.twitterUrl.trim();
      if (parsed.telegramUrl?.trim()) {
        row.telegramUrl = parsed.telegramUrl.trim();
      }
      if (parsed.explorerUrl?.trim()) {
        row.explorerUrl = parsed.explorerUrl.trim();
      }
      if (parsed.coingeckoId?.trim()) {
        row.coingeckoId = parsed.coingeckoId.trim();
      }
      const known = knownCoinGecko(row.baseAsset);
      if (known) {
        row.coingeckoId = known.id;
        if (!row.iconUrl || row.iconUrl.includes('cryptocurrency-icons')) {
          row.iconUrl = known.iconUrl;
        }
      }
      const aiIcon = parsed.iconUrl?.trim();
      if (
        aiIcon &&
        /^https?:\/\//i.test(aiIcon) &&
        (!row.iconUrl || row.iconUrl.includes('cryptocurrency-icons'))
      ) {
        row.iconUrl = aiIcon;
      }
      row.source = 'ai';
      await this.repo.save(row);

      if (row.coingeckoId && (!row.iconUrl || row.source === 'cdn')) {
        await this.enrichFromCoinGecko(row.baseAsset);
      }
    } catch (err) {
      this.logger.warn(
        `AI coin parse failed for ${row.baseAsset}: ${(err as Error).message}`,
      );
    }
    return row;
  }

  async aiCompleteBatch(limit = 15): Promise<{ updated: number }> {
    const rows = await this.repo
      .createQueryBuilder('c')
      .where('(c.description IS NULL OR c.description = :empty)', {
        empty: '',
      })
      .andWhere('c.manualLock = false')
      .orderBy('c.updatedAt', 'ASC')
      .take(limit)
      .getMany();

    let updated = 0;
    for (const row of rows) {
      const before = row.description;
      await this.aiComplete(row.baseAsset);
      const after = await this.repo.findOne({
        where: { baseAsset: row.baseAsset },
      });
      if (after?.description && after.description !== before) updated++;
      await new Promise((r) => setTimeout(r, 400));
    }
    return { updated };
  }

  async upsertManual(
    baseAssetRaw: string,
    patch: {
      name?: string | null;
      iconUrl?: string | null;
      shortTagline?: string | null;
      description?: string | null;
      descriptionFa?: string | null;
      descriptionEn?: string | null;
      website?: string | null;
      whitepaperUrl?: string | null;
      twitterUrl?: string | null;
      telegramUrl?: string | null;
      explorerUrl?: string | null;
      coingeckoId?: string | null;
      manualLock?: boolean;
    },
  ): Promise<CoinInfo> {
    const row = await this.getOrCreate(baseAssetRaw);
    if (patch.name !== undefined) row.name = patch.name?.trim() || null;
    if (patch.iconUrl !== undefined) {
      row.iconUrl = patch.iconUrl?.trim() || null;
      row.source = 'manual';
    }
    if (patch.shortTagline !== undefined) {
      row.shortTagline = patch.shortTagline?.trim().slice(0, 240) || null;
    }
    if (patch.description !== undefined) {
      row.description = patch.description?.trim() || null;
    }
    if (patch.descriptionFa !== undefined) {
      row.descriptionFa = patch.descriptionFa?.trim() || null;
      if (row.descriptionFa) row.description = row.descriptionFa;
    }
    if (patch.descriptionEn !== undefined) {
      row.descriptionEn = patch.descriptionEn?.trim() || null;
    }
    if (patch.website !== undefined) {
      row.website = patch.website?.trim() || null;
    }
    if (patch.whitepaperUrl !== undefined) {
      row.whitepaperUrl = patch.whitepaperUrl?.trim() || null;
    }
    if (patch.twitterUrl !== undefined) {
      row.twitterUrl = patch.twitterUrl?.trim() || null;
    }
    if (patch.telegramUrl !== undefined) {
      row.telegramUrl = patch.telegramUrl?.trim() || null;
    }
    if (patch.explorerUrl !== undefined) {
      row.explorerUrl = patch.explorerUrl?.trim() || null;
    }
    if (patch.coingeckoId !== undefined) {
      row.coingeckoId = patch.coingeckoId?.trim() || null;
    }
    if (patch.manualLock !== undefined) row.manualLock = patch.manualLock;
    return this.repo.save(row);
  }

  private async searchCoinGecko(symbol: string): Promise<{
    id: string;
    name: string;
    thumb?: string;
    large?: string;
  } | null> {
    const known = knownCoinGecko(symbol);
    if (known) {
      return {
        id: known.id,
        name: known.name,
        large: known.iconUrl,
        thumb: known.iconUrl,
      };
    }
    const list = await this.coinList();
    const sym = symbol.toLowerCase();
    const exact = list.filter((c) => c.symbol.toLowerCase() === sym);
    const pick =
      exact.find((c) => c.id === sym) ||
      exact.sort((a, b) => a.id.length - b.id.length)[0];
    if (!pick) {
      const url = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(symbol)}`;
      const res = await http.get(url, {
        headers: { Accept: 'application/json' },
      });
      if (res.status >= 400) return null;
      const coins = (res.data?.coins ?? []) as Array<{
        id: string;
        name: string;
        symbol: string;
        thumb?: string;
        large?: string;
      }>;
      const hit =
        coins.find((c) => c.symbol?.toUpperCase() === symbol.toUpperCase()) ??
        coins[0];
      return hit
        ? {
            id: hit.id,
            name: hit.name,
            thumb: hit.thumb,
            large: hit.large,
          }
        : null;
    }

    // Resolve image via /coins/{id} is heavy — use search for image
    const url = `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(pick.id)}`;
    const res = await http.get(url);
    const coins = (res.data?.coins ?? []) as Array<{
      id: string;
      name: string;
      thumb?: string;
      large?: string;
    }>;
    const hit = coins.find((c) => c.id === pick.id) ?? coins[0];
    return {
      id: pick.id,
      name: pick.name,
      thumb: hit?.thumb,
      large: hit?.large,
    };
  }

  private async coinList(): Promise<
    Array<{ id: string; symbol: string; name: string }>
  > {
    const ttl = 6 * 60 * 60 * 1000;
    if (this.cgListCache && Date.now() - this.cgListAt < ttl) {
      return this.cgListCache;
    }
    const res = await http.get(
      'https://api.coingecko.com/api/v3/coins/list?include_platform=false',
    );
    if (res.status >= 400 || !Array.isArray(res.data)) {
      return this.cgListCache ?? [];
    }
    this.cgListCache = res.data;
    this.cgListAt = Date.now();
    return this.cgListCache!;
  }
}
