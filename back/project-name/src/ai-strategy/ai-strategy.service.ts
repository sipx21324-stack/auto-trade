import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { User } from '../user/user.entity';
import { AccountService } from '../account/account.service';
import { ModelRouterService } from '../ai/model-router.service';
import { MarketplaceService } from '../marketplace/marketplace.service';
import { AiStrategyTemplate } from './entities/ai-strategy-template.entity';
import { AiStrategyInstance } from './entities/ai-strategy-instance.entity';
import { AiStrategyTriggerLog } from './entities/ai-strategy-events.entity';
import {
  defaultEventSpec,
  type AiStrategySpec,
  type FeedTab,
} from './ai-strategy.types';

const MIN_MARGIN = 20;

@Injectable()
export class AiStrategyService {
  private readonly logger = new Logger(AiStrategyService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(AiStrategyTemplate)
    private readonly templates: Repository<AiStrategyTemplate>,
    @InjectRepository(AiStrategyInstance)
    private readonly instances: Repository<AiStrategyInstance>,
    @InjectRepository(AiStrategyTriggerLog)
    private readonly logs: Repository<AiStrategyTriggerLog>,
    private readonly accounts: AccountService,
    private readonly models: ModelRouterService,
    private readonly marketplace: MarketplaceService,
  ) {}

  liveEnabled() {
    const v = this.config.get<string>('AI_STRATEGY_LIVE');
    if (v === '0' || v === 'false') return false;
    return true;
  }

  async feed(tab: FeedTab = 'hot', symbol?: string, limit = 24) {
    const take = Math.min(60, Math.max(1, limit));
    let rows = await this.templates.find({
      where: { published: true },
      order: { heat: 'DESC' },
      take: 80,
    });
    if (symbol) {
      const u = symbol.toUpperCase();
      const base = u.replace(/-SWAP-.*$/, '');
      rows = rows.filter(
        (r) =>
          r.symbol.toUpperCase().includes(base) ||
          r.symbol.toUpperCase() === u,
      );
    }

    if (tab === 'roi') {
      rows = [...rows].sort((a, b) => b.roi7d - a.roi7d);
    } else if (tab === 'wr') {
      rows = [...rows].sort((a, b) => b.winRate7d - a.winRate7d);
    } else {
      rows = [...rows].sort((a, b) => b.heat - a.heat || b.roi7d - a.roi7d);
    }

    let marketCards: Array<Record<string, unknown>> = [];
    try {
      const pub = await this.marketplace.listPublic(12);
      marketCards = (pub ?? []).slice(0, 6).map((m: any) => ({
        id: `mkt-${m.id}`,
        name: m.title,
        kind: 'technical',
        symbol: symbol || 'BTC-SWAP-USDT',
        leverage: 20,
        heat: 40 + Number(m.likes ?? 0),
        winRate7d: Number(m.metrics?.winRate ?? m.metrics?.win_rate ?? 50),
        roi7d: Number(m.metrics?.roi ?? m.metrics?.totalReturnPct ?? 0),
        summary: m.description || 'Marketplace Lean strategy',
        source: 'marketplace',
        marketplaceId: m.id,
      }));
    } catch {
      /* optional */
    }

    const cards = [
      ...rows.slice(0, take).map((t) => ({
        id: t.id,
        name: t.name,
        kind: t.kind,
        symbol: t.symbol,
        leverage: t.leverage,
        heat: t.heat,
        winRate7d: t.winRate7d,
        roi7d: t.roi7d,
        summary: t.summary,
        source: t.source,
        spec: t.spec,
      })),
      ...marketCards,
    ];

    return { tab, live: this.liveEnabled(), count: cards.length, cards };
  }

  async generate(body: {
    prompt: string;
    symbol?: string;
    lang?: 'fa' | 'en';
  }) {
    const symbol = (body.symbol || 'BTC-SWAP-USDT').toUpperCase();
    const lang = body.lang === 'en' ? 'en' : 'fa';
    const prompt = String(body.prompt ?? '').trim();
    if (!prompt) throw new BadRequestException('prompt required');

    const fallback = defaultEventSpec(symbol);
    fallback.labels = {
      ...fallback.labels,
      title: prompt.slice(0, 80),
    };

    const llm = await this.models.json<{
      name?: string;
      explanation?: string;
      spec?: AiStrategySpec;
    }>(
      'analysis',
      lang === 'fa'
        ? `تو معمار استراتژی CELORAX هستی. فقط JSON:
{"name":"...","explanation":"...","spec":{kind,symbol,leverage,sideMode,open:{logic,conditions},close:{tpRoiPct,slRoiPct},labels}}
kind یکی از event_reaction|technical|price. conditions.type: news_keyword|vip_post|price_move|breakout_scan|rsi.
برای event_reaction حتماً news_keyword یا vip_post + price_move بگذار.`
        : `You are CELORAX strategy architect. JSON only:
{"name":"...","explanation":"...","spec":{...}}
kinds: event_reaction|technical|price. Include actionable open/close params.`,
      JSON.stringify({ prompt, symbol }),
      { maxTokens: 900, temperature: 0.3 },
    );

    const spec: AiStrategySpec = {
      ...fallback,
      ...(llm?.spec ?? {}),
      symbol: llm?.spec?.symbol || symbol,
      leverage: Math.min(
        100,
        Math.max(1, Number(llm?.spec?.leverage ?? fallback.leverage) || 20),
      ),
      close: {
        tpRoiPct: Number(llm?.spec?.close?.tpRoiPct ?? 10) || 10,
        slRoiPct: Number(llm?.spec?.close?.slRoiPct ?? 10) || 10,
      },
      open: llm?.spec?.open ?? fallback.open,
      sideMode: llm?.spec?.sideMode ?? 'both',
      kind: llm?.spec?.kind ?? 'event_reaction',
      labels: {
        ...fallback.labels,
        ...(llm?.spec?.labels ?? {}),
        title: llm?.name || llm?.spec?.labels?.title || fallback.labels?.title,
      },
    };

    return {
      name: llm?.name || spec.labels?.title || 'AI Strategy',
      explanation:
        llm?.explanation ||
        (lang === 'fa'
          ? 'استراتژی رویدادمحور بر اساس پرامپت شما ساخته شد.'
          : 'Event-reaction strategy built from your prompt.'),
      spec,
      source: llm ? 'ai' : 'rules',
    };
  }

  async chat(body: {
    message: string;
    spec: AiStrategySpec;
    lang?: 'fa' | 'en';
  }) {
    const message = String(body.message ?? '').trim();
    if (!message) throw new BadRequestException('message required');
    if (!body.spec) throw new BadRequestException('spec required');
    const lang = body.lang === 'en' ? 'en' : 'fa';

    const llm = await this.models.json<{
      reply?: string;
      spec?: AiStrategySpec;
    }>(
      'analysis',
      lang === 'fa'
        ? `کاربر استراتژی را اصلاح می‌کند. JSON: {"reply":"...","spec":{...به‌روز}} مشخصات قبلی را حفظ کن مگر تغییر خواسته شود.`
        : `User refines a strategy. JSON: {"reply":"...","spec":{updated}}. Keep prior fields unless asked to change.`,
      JSON.stringify({ message, spec: body.spec }),
      { maxTokens: 800, temperature: 0.25 },
    );

    return {
      reply:
        llm?.reply ||
        (lang === 'fa'
          ? 'پارامترها به‌روز شد.'
          : 'Parameters updated.'),
      spec: llm?.spec ? { ...body.spec, ...llm.spec } : body.spec,
      source: llm ? 'ai' : 'passthrough',
    };
  }

  async createInstance(
    user: User,
    body: {
      accountId: number;
      name?: string;
      symbol?: string;
      templateId?: number;
      spec?: AiStrategySpec;
      explanation?: string;
      marginUsdt?: number;
      tpRoiPct?: number;
      slRoiPct?: number;
      timezone?: string;
      addOnRepeat?: boolean;
    },
  ) {
    await this.accounts.findOne(body.accountId, user);
    let spec = body.spec;
    let name = body.name;
    let templateId: number | null = body.templateId ?? null;

    if (body.templateId) {
      const t = await this.templates.findOne({
        where: { id: body.templateId, published: true },
      });
      if (!t) throw new NotFoundException('Template not found');
      spec = structuredClone(t.spec);
      name = name || t.name;
      templateId = t.id;
    }
    if (!spec) throw new BadRequestException('spec or templateId required');

    const symbol = (body.symbol || spec.symbol || 'BTC-SWAP-USDT').toUpperCase();
    spec = { ...spec, symbol };

    const row = this.instances.create({
      userId: user.id,
      accountId: body.accountId,
      name: name || spec.labels?.title || 'AI Strategy',
      symbol,
      status: 'draft',
      spec,
      marginUsdt: Math.max(MIN_MARGIN, Number(body.marginUsdt ?? MIN_MARGIN)),
      tpRoiPct: Number(body.tpRoiPct ?? spec.close.tpRoiPct ?? 10),
      slRoiPct: Number(body.slRoiPct ?? spec.close.slRoiPct ?? 10),
      timezone: body.timezone || 'UTC+0',
      addOnRepeat: Boolean(body.addOnRepeat),
      templateId,
      explanation: body.explanation ?? null,
      pendingWatch: null,
    });
    return this.instances.save(row);
  }

  async arm(
    user: User,
    id: number,
    body: {
      marginUsdt: number;
      tpRoiPct?: number;
      slRoiPct?: number;
      timezone?: string;
      addOnRepeat?: boolean;
      agreed?: boolean;
    },
  ) {
    if (!this.liveEnabled()) {
      throw new ForbiddenException(
        'AI Strategy live trading disabled (AI_STRATEGY_LIVE=0)',
      );
    }
    if (!body.agreed) {
      throw new BadRequestException('Must agree to AI Strategy policy');
    }
    const margin = Number(body.marginUsdt);
    if (!(margin >= MIN_MARGIN)) {
      throw new BadRequestException(`Investment must be ≥ ${MIN_MARGIN} USDT`);
    }

    const inst = await this.getOwned(user, id);
    const account = await this.accounts.findOne(inst.accountId, user);
    await this.accounts.assertAccountTradable(account);
    if (Number(account.balance) + 1e-8 < margin) {
      throw new BadRequestException(
        'Insufficient balance. Deposit or transfer to continue.',
      );
    }

    inst.marginUsdt = margin;
    if (body.tpRoiPct != null) inst.tpRoiPct = Number(body.tpRoiPct);
    if (body.slRoiPct != null) inst.slRoiPct = Number(body.slRoiPct);
    if (body.timezone) inst.timezone = body.timezone;
    if (body.addOnRepeat != null) inst.addOnRepeat = Boolean(body.addOnRepeat);
    inst.spec = {
      ...inst.spec,
      close: {
        tpRoiPct: inst.tpRoiPct,
        slRoiPct: inst.slRoiPct,
      },
    };
    inst.status = 'armed';
    inst.armedAt = new Date();
    inst.lastError = null;
    const saved = await this.instances.save(inst);
    await this.log(saved, 'armed', null, null, `margin=${margin}`);
    return saved;
  }

  async pause(user: User, id: number) {
    const inst = await this.getOwned(user, id);
    if (!['armed', 'running'].includes(inst.status)) {
      throw new BadRequestException('Only armed/running strategies can pause');
    }
    inst.status = 'paused';
    await this.instances.save(inst);
    await this.log(inst, 'paused', null, null, null);
    return inst;
  }

  async stop(user: User, id: number) {
    const inst = await this.getOwned(user, id);
    inst.status = 'stopped';
    inst.pendingWatch = null;
    await this.instances.save(inst);
    await this.log(inst, 'stopped', null, null, null);
    return inst;
  }

  async resume(user: User, id: number) {
    const inst = await this.getOwned(user, id);
    if (inst.status !== 'paused') {
      throw new BadRequestException('Only paused strategies can resume');
    }
    if (!this.liveEnabled()) {
      throw new ForbiddenException('AI Strategy live trading disabled');
    }
    inst.status = 'armed';
    await this.instances.save(inst);
    await this.log(inst, 'resumed', null, null, null);
    return inst;
  }

  async mine(user: User, statuses?: string[]) {
    const where: any = { userId: user.id };
    if (statuses?.length) {
      where.status = In(statuses);
    }
    return this.instances.find({
      where,
      order: { updatedAt: 'DESC' },
      take: 50,
    });
  }

  async get(user: User, id: number) {
    return this.getOwned(user, id);
  }

  async importById(user: User, accountId: number, templateId: number) {
    return this.createInstance(user, { accountId, templateId });
  }

  private async getOwned(user: User, id: number) {
    const inst = await this.instances.findOne({ where: { id } });
    if (!inst) throw new NotFoundException('Strategy instance not found');
    if (inst.userId !== user.id && !this.isAdmin(user)) {
      throw new ForbiddenException();
    }
    return inst;
  }

  private isAdmin(user: User) {
    const roles = (user as any).roles ?? [];
    const names = Array.isArray(roles)
      ? roles.map((r: any) => (typeof r === 'string' ? r : r?.name))
      : [];
    return names.some((n: string) => n === 'admin' || n === 'super_admin');
  }

  async log(
    inst: AiStrategyInstance,
    action: string,
    side: 'long' | 'short' | null,
    positionId: number | null,
    detail: string | null,
    meta?: Record<string, unknown>,
    eventId?: number | null,
  ) {
    try {
      await this.logs.save(
        this.logs.create({
          instanceId: inst.id,
          userId: inst.userId,
          action,
          side,
          positionId,
          eventId: eventId ?? null,
          detail,
          meta: meta ?? null,
        }),
      );
    } catch (err) {
      this.logger.warn(`log failed: ${(err as Error).message}`);
    }
  }
}
