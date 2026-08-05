import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StrategyListing } from './strategy-listing.entity';
import { LeanPipelineService } from '../lean/lean-pipeline.service';
import { User } from '../user/user.entity';

@Injectable()
export class MarketplaceService {
  constructor(
    @InjectRepository(StrategyListing)
    private readonly repo: Repository<StrategyListing>,
    private readonly lean: LeanPipelineService,
  ) {}

  async publish(opts: {
    user: User;
    title: string;
    description?: string;
    leanRunId?: number;
    spec?: Record<string, unknown>;
    metrics?: Record<string, unknown>;
    review?: Record<string, unknown>;
    symbol?: string;
    visibility?: 'public' | 'private' | 'unlisted';
  }) {
    let spec = opts.spec;
    let metrics = opts.metrics ?? null;
    let review = opts.review ?? null;
    let symbol = opts.symbol || 'btc_usdt';
    let leanRunId = opts.leanRunId ?? null;

    if (opts.leanRunId) {
      const run = await this.lean.getRun(opts.leanRunId);
      if (!run) throw new NotFoundException('Lean run not found');
      if (run.userId && run.userId !== opts.user.id) {
        throw new ForbiddenException('Not your lean run');
      }
      spec = run.spec;
      metrics = run.metrics;
      review = run.review;
      symbol = run.symbol;
      leanRunId = run.id;
    }

    if (!spec) throw new BadRequestException('spec or leanRunId required');

    return this.repo.save(
      this.repo.create({
        userId: opts.user.id,
        title: opts.title.slice(0, 160),
        description: opts.description ?? null,
        symbol,
        spec,
        metrics,
        review,
        leanRunId,
        visibility: opts.visibility ?? 'public',
        clones: 0,
        likes: 0,
        engine: 'lean',
      }),
    );
  }

  async listPublic(limit = 30) {
    return this.repo.find({
      where: { visibility: 'public' },
      order: { likes: 'DESC', createdAt: 'DESC' },
      take: Math.min(50, Math.max(1, limit)),
    });
  }

  async listMine(userId: number) {
    return this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  async get(id: number) {
    const row = await this.repo.findOne({ where: { id } });
    if (!row) throw new NotFoundException('Listing not found');
    return row;
  }

  async like(id: number) {
    const row = await this.get(id);
    row.likes += 1;
    return this.repo.save(row);
  }

  async clone(id: number, user: User) {
    const src = await this.get(id);
    if (src.visibility === 'private' && src.userId !== user.id) {
      throw new ForbiddenException('Private listing');
    }
    src.clones += 1;
    await this.repo.save(src);

    const copy = await this.repo.save(
      this.repo.create({
        userId: user.id,
        title: `${src.title} (clone)`,
        description: src.description,
        symbol: src.symbol,
        spec: src.spec,
        metrics: src.metrics,
        review: src.review,
        leanRunId: src.leanRunId,
        visibility: 'private',
        clones: 0,
        likes: 0,
        engine: src.engine,
      }),
    );
    return copy;
  }
}
