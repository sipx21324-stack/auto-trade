import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { Repository } from 'typeorm';
import { BingxService } from '../bingx/bingx.service';
import { ToobitSpotAsset } from './toobit-spot-asset.entity';
import { resolveMarketIconUrl } from './market-icon';
import { UpdateSpotAssetDto } from './dto/update-spot-asset.dto';

export type SpotMarketWithMeta = {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  baseAssetName: string;
  quoteAssetName: string;
  allowMargin: boolean;
  displayName: string;
  iconUrl: string | null;
  hasCustomIcon: boolean;
  hasCustomName: boolean;
  visible: boolean;
  description: string | null;
  website: string | null;
};

@Injectable()
export class ToobitSpotAssetService {
  private readonly logger = new Logger(ToobitSpotAssetService.name);
  /** Avoid hammering Toobit exchangeInfo on every admin refresh. */
  private listCache: {
    at: number;
    payload: {
      count: number;
      serverTime: number | null;
      symbols: SpotMarketWithMeta[];
    };
  } | null = null;
  private static readonly LIST_CACHE_MS = 60_000;

  constructor(
    private readonly bingx: BingxService,
    @InjectRepository(ToobitSpotAsset)
    private readonly repo: Repository<ToobitSpotAsset>,
  ) {}

  private normBase(raw: string): string {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  defaultIcon(baseAsset: string): string | null {
    return resolveMarketIconUrl(baseAsset, 'crypto');
  }

  private invalidateListCache() {
    this.listCache = null;
  }

  async listMerged(opts?: {
    publicOnly?: boolean;
    /** Bypass TTL cache (admin hard refresh). */
    force?: boolean;
  }): Promise<{
    count: number;
    serverTime: number | null;
    symbols: SpotMarketWithMeta[];
  }> {
    const now = Date.now();
    const fresh =
      !opts?.force &&
      this.listCache &&
      now - this.listCache.at < ToobitSpotAssetService.LIST_CACHE_MS
        ? this.listCache.payload
        : null;

    let payload = fresh;
    if (!payload) {
      const live = await this.bingx.listSpotMarkets();
      const overrides = await this.repo.find();
      const byBase = new Map(overrides.map((o) => [o.baseAsset, o]));

      const symbols: SpotMarketWithMeta[] = [];
      for (const s of live.symbols) {
        const base = this.normBase(s.baseAsset);
        if (!base) continue;
        const o = byBase.get(base);

        const defaultIcon = this.defaultIcon(base);
        const iconUrl = o?.iconUrl?.trim() || defaultIcon;
        const displayName =
          o?.displayName?.trim() ||
          s.baseAssetName?.trim() ||
          base;

        symbols.push({
          ...s,
          baseAsset: base,
          displayName,
          iconUrl,
          hasCustomIcon: Boolean(o?.iconUrl?.trim()),
          hasCustomName: Boolean(o?.displayName?.trim()),
          visible: o?.visible ?? true,
          description: o?.description ?? null,
          website: o?.website ?? null,
        });
      }

      payload = {
        count: symbols.length,
        serverTime: live.serverTime,
        symbols,
      };
      this.listCache = { at: now, payload };
    }

    if (opts?.publicOnly) {
      const symbols = payload.symbols.filter((s) => s.visible !== false);
      return {
        count: symbols.length,
        serverTime: payload.serverTime,
        symbols,
      };
    }

    return payload;
  }

  async getDetail(baseAssetRaw: string) {
    const baseAsset = this.normBase(baseAssetRaw);
    if (!baseAsset) throw new NotFoundException('Invalid asset');

    const live = await this.bingx.listSpotMarkets();
    const pairs = live.symbols.filter(
      (s) => this.normBase(s.baseAsset) === baseAsset,
    );
    if (pairs.length === 0) {
      throw new NotFoundException(`Spot asset ${baseAsset} not found on BingX`);
    }

    const override = await this.repo.findOne({ where: { baseAsset } });
    const sample = pairs[0];
    const defaultIcon = this.defaultIcon(baseAsset);

    return {
      baseAsset,
      exchangeName: sample.baseAssetName || baseAsset,
      displayName: override?.displayName ?? null,
      iconUrl: override?.iconUrl ?? null,
      resolvedIconUrl: override?.iconUrl?.trim() || defaultIcon,
      defaultIconUrl: defaultIcon,
      description: override?.description ?? null,
      website: override?.website ?? null,
      visible: override?.visible ?? true,
      adminNote: override?.adminNote ?? null,
      pairs: pairs.map((p) => ({
        symbol: p.symbol,
        quoteAsset: p.quoteAsset,
        status: p.status,
        allowMargin: p.allowMargin,
      })),
      updatedAt: override?.updatedAt ?? null,
    };
  }

  async upsert(
    baseAssetRaw: string,
    dto: UpdateSpotAssetDto,
  ): Promise<ToobitSpotAsset> {
    const baseAsset = this.normBase(baseAssetRaw);
    if (!baseAsset) throw new NotFoundException('Invalid asset');

    // Ensure asset exists on exchange (or allow creating override anyway for future)
    let row = await this.repo.findOne({ where: { baseAsset } });
    if (!row) {
      row = this.repo.create({
        baseAsset,
        displayName: null,
        iconUrl: null,
        description: null,
        website: null,
        visible: true,
        adminNote: null,
      });
    }

    if (dto.displayName !== undefined) {
      const v = dto.displayName?.trim() || null;
      row.displayName = v;
    }
    if (dto.iconUrl !== undefined) {
      const v = dto.iconUrl?.trim() || null;
      row.iconUrl = v;
    }
    if (dto.description !== undefined) {
      row.description = dto.description?.trim() || null;
    }
    if (dto.website !== undefined) {
      row.website = dto.website?.trim() || null;
    }
    if (dto.visible !== undefined) {
      row.visible = Boolean(dto.visible);
    }
    if (dto.adminNote !== undefined) {
      row.adminNote = dto.adminNote?.trim() || null;
    }

    const saved = await this.repo.save(row);
    this.invalidateListCache();
    return saved;
  }

  async saveUploadedIcon(
    baseAssetRaw: string,
    file: { buffer: Buffer; originalname: string; mimetype?: string },
  ) {
    const baseAsset = this.normBase(baseAssetRaw);
    if (!baseAsset) throw new NotFoundException('Invalid asset');
    if (!file?.buffer?.length) {
      throw new NotFoundException('No file uploaded');
    }

    const ext =
      extname(file.originalname || '').toLowerCase() ||
      (file.mimetype?.includes('png')
        ? '.png'
        : file.mimetype?.includes('webp')
          ? '.webp'
          : file.mimetype?.includes('jpeg') || file.mimetype?.includes('jpg')
            ? '.jpg'
            : '.png');
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)
      ? ext
      : '.png';

    const dir = join(process.cwd(), 'uploads', 'spot-icons');
    await mkdir(dir, { recursive: true });
    const filename = `${baseAsset.toLowerCase()}-${Date.now()}${safeExt}`;
    await writeFile(join(dir, filename), file.buffer);

    const iconUrl = `/uploads/spot-icons/${filename}`;
    const saved = await this.upsert(baseAsset, { iconUrl });
    this.logger.log(`Spot icon uploaded for ${baseAsset}: ${iconUrl}`);
    return { ...saved, iconUrl };
  }
}
