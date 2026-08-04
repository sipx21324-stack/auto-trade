import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios, { type AxiosInstance } from 'axios';
import { Repository } from 'typeorm';
import { OpenRouterService } from '../ai/openrouter.service';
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
        description: null,
        website: null,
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
    if (row.manualLock) return row;

    const base = row.baseAsset;
    try {
      const hit = await this.searchCoinGecko(base);
      if (hit) {
        row.coingeckoId = hit.id;
        row.name = hit.name;
        row.iconUrl = hit.large || hit.thumb || row.iconUrl;
        row.source = 'coingecko';
        await this.repo.save(row);
        return row;
      }
    } catch (err) {
      this.logger.warn(
        `CoinGecko enrich ${base}: ${(err as Error).message}`,
      );
    }

    if (!row.iconUrl) {
      row.iconUrl = this.cdnGuess(base);
      row.source = 'cdn';
      await this.repo.save(row);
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

    const res = await this.ai.chat(
      [
        {
          role: 'system',
          content:
            'You are a crypto market data assistant for an exchange. Return strict JSON only.',
        },
        {
          role: 'user',
          content: `Fill coin info for base asset "${row.baseAsset}".
Return JSON: {"name":"string","description":"2-3 sentence Persian+English mix or Persian","website":"https://... or null","iconHint":"coingecko id if known"}
Keep description factual and short for a trading UI.`,
        },
      ],
      {
        maxTokens: 500,
        temperature: 0.2,
        responseFormat: { type: 'json_object' },
      },
    );

    try {
      const parsed = JSON.parse(res.content) as {
        name?: string;
        description?: string;
        website?: string | null;
      };
      if (parsed.name?.trim() && !row.name) row.name = parsed.name.trim();
      if (parsed.description?.trim()) {
        row.description = parsed.description.trim();
      }
      if (parsed.website?.trim()) row.website = parsed.website.trim();
      row.source = 'ai';
      await this.repo.save(row);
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
      description?: string | null;
      website?: string | null;
      manualLock?: boolean;
    },
  ): Promise<CoinInfo> {
    const row = await this.getOrCreate(baseAssetRaw);
    if (patch.name !== undefined) row.name = patch.name?.trim() || null;
    if (patch.iconUrl !== undefined) {
      row.iconUrl = patch.iconUrl?.trim() || null;
      row.source = 'manual';
    }
    if (patch.description !== undefined) {
      row.description = patch.description?.trim() || null;
    }
    if (patch.website !== undefined) {
      row.website = patch.website?.trim() || null;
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
