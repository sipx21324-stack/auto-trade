import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import {
  BulletChatMessage,
  type BulletSentiment,
} from './bullet-chat.entity';

export type BulletView = {
  id: number;
  symbol: string;
  displayName: string;
  body: string;
  sentiment: BulletSentiment;
  createdAt: string;
};

@Injectable()
export class BulletChatService {
  private readonly logger = new Logger(BulletChatService.name);
  /** userId → last send ms */
  private readonly lastSend = new Map<number, number>();
  private readonly minIntervalMs = 2_000;

  constructor(
    @InjectRepository(BulletChatMessage)
    private readonly repo: Repository<BulletChatMessage>,
  ) {}

  maskName(name: string | null | undefined, email?: string | null): string {
    const raw = (name?.trim() || email?.split('@')[0] || 'u').trim();
    const first = raw[0] ?? 'u';
    return `${first}****`;
  }

  toView(row: BulletChatMessage): BulletView {
    return {
      id: row.id,
      symbol: row.symbol,
      displayName: row.displayName,
      body: row.body,
      sentiment: row.sentiment,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
    };
  }

  async recent(symbol: string, limit = 40): Promise<BulletView[]> {
    const sym = this.normalizeSymbol(symbol);
    const take = Math.min(Math.max(limit, 1), 100);
    const rows = await this.repo.find({
      where: { symbol: sym },
      order: { id: 'DESC' },
      take,
    });
    return rows.reverse().map((r) => this.toView(r));
  }

  async send(
    user: User,
    input: {
      symbol: string;
      body: string;
      sentiment?: BulletSentiment;
    },
  ): Promise<BulletView> {
    const symbol = this.normalizeSymbol(input.symbol);
    const body = String(input.body ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50);
    if (!body) throw new BadRequestException('Comment is empty');

    const now = Date.now();
    const prev = this.lastSend.get(user.id) ?? 0;
    if (now - prev < this.minIntervalMs) {
      throw new BadRequestException('Please wait a moment before sending again');
    }
    this.lastSend.set(user.id, now);

    const sentiment: BulletSentiment =
      input.sentiment === 'bullish' || input.sentiment === 'bearish'
        ? input.sentiment
        : 'neutral';

    const row = await this.repo.save(
      this.repo.create({
        symbol,
        userId: user.id,
        displayName: this.maskName(user.name, user.email),
        body,
        sentiment,
      }),
    );

    // Soft prune: keep table from growing forever (best-effort)
    void this.pruneOld(symbol).catch((err) =>
      this.logger.debug(`prune failed: ${String(err)}`),
    );

    return this.toView(row);
  }

  private normalizeSymbol(raw: string): string {
    const s = String(raw ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (s.length < 3 || s.length > 64) {
      throw new BadRequestException('Invalid symbol');
    }
    return s;
  }

  private async pruneOld(symbol: string) {
    const keep = 500;
    const newest = await this.repo.find({
      where: { symbol },
      order: { id: 'DESC' },
      take: keep,
      select: { id: true },
    });
    if (newest.length < keep) return;
    const minKeepId = newest[newest.length - 1]?.id;
    if (!minKeepId) return;
    await this.repo
      .createQueryBuilder()
      .delete()
      .where('symbol = :symbol AND id < :minKeepId', { symbol, minKeepId })
      .execute();
  }
}
