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
import { AiStrategyContextService } from './ai-strategy-context.service';
import { LeanPipelineService } from '../lean/lean-pipeline.service';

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
    private readonly context: AiStrategyContextService,
    private readonly lean: LeanPipelineService,
  ) {}

  liveEnabled() {
    const v = this.config.get<string>('AI_STRATEGY_LIVE');
    if (v === '0' || v === 'false') return false;
    return true;
  }

  async feed(tab: FeedTab = 'hot', symbol?: string, limit = 24) {
    const take = Math.min(60, Math.max(1, limit));
    const target = (symbol || 'BTC-SWAP-USDT').toUpperCase();
    const base = target.replace(/-SWAP-.*$/i, '') || 'BTC';
    let rows = await this.templates.find({
      where: { published: true },
      order: { heat: 'DESC' },
      take: 80,
    });

    // Prefer same-underlying templates, then adapt the rest onto the desk symbol
    // so CYS/alt desks are not stuck with an empty BTC-only feed.
    const scoreRow = (r: AiStrategyTemplate) => {
      const s = r.symbol.toUpperCase();
      if (s === target) return 2;
      if (s.includes(base)) return 1;
      return 0;
    };
    rows = [...rows].sort((a, b) => {
      const ds = scoreRow(b) - scoreRow(a);
      if (ds) return ds;
      if (tab === 'roi') return b.roi7d - a.roi7d;
      if (tab === 'wr') return b.winRate7d - a.winRate7d;
      return b.heat - a.heat || b.roi7d - a.roi7d;
    });

    let marketCards: Array<Record<string, unknown>> = [];
    try {
      const pub = await this.marketplace.listPublic(12);
      marketCards = (pub ?? []).slice(0, 6).map((m: any) => {
        const spec = defaultEventSpec(target);
        return {
          id: `mkt-${m.id}`,
          name: m.title,
          kind: 'technical',
          symbol: target,
          leverage: 20,
          heat: 40 + Number(m.likes ?? 0),
          winRate7d: Number(m.metrics?.winRate ?? m.metrics?.win_rate ?? 50),
          roi7d: Number(m.metrics?.roi ?? m.metrics?.totalReturnPct ?? 0),
          summary: m.description || 'Marketplace Lean strategy',
          source: 'marketplace',
          marketplaceId: m.id,
          spec: {
            ...spec,
            kind: 'technical' as const,
            leverage: 20,
            labels: {
              ...spec.labels,
              title: String(m.title || `${base} Marketplace`),
            },
          },
        };
      });
    } catch {
      /* optional */
    }

    const cards = [
      ...rows.slice(0, take).map((t) => {
        const adapted = this.adaptSpecToSymbol(t.spec, target, t.name);
        return {
          id: t.id,
          name: adapted.name,
          kind: t.kind,
          symbol: target,
          leverage: t.leverage,
          heat: t.heat,
          winRate7d: t.winRate7d,
          roi7d: t.roi7d,
          summary: t.summary,
          source: t.source,
          spec: adapted.spec,
        };
      }),
      ...marketCards,
    ];

    return { tab, live: this.liveEnabled(), count: cards.length, cards };
  }

  /** Remap a template/spec onto the futures desk symbol (e.g. BTC → CYS). */
  private adaptSpecToSymbol(
    spec: AiStrategySpec | null | undefined,
    targetSymbol: string,
    fallbackName?: string,
  ): { name: string; spec: AiStrategySpec } {
    const target = targetSymbol.toUpperCase();
    const base = target.replace(/-SWAP-.*$/i, '') || 'BTC';
    const src = spec?.symbol?.toUpperCase() || '';
    const srcBase = src.replace(/-SWAP-.*$/i, '') || 'BTC';
    const next = spec
      ? { ...spec, symbol: target }
      : defaultEventSpec(target);
    const title =
      next.labels?.title ||
      fallbackName ||
      `${base} Strategy`;
    const renamed = title.replace(new RegExp(srcBase, 'ig'), base);
    return {
      name: renamed,
      spec: {
        ...next,
        labels: {
          ...next.labels,
          title: renamed,
          longTrigger: next.labels?.longTrigger?.replace(
            new RegExp(srcBase, 'ig'),
            base,
          ),
          shortTrigger: next.labels?.shortTrigger?.replace(
            new RegExp(srcBase, 'ig'),
            base,
          ),
        },
      },
    };
  }

  async generate(body: {
    prompt: string;
    symbol?: string;
    lang?: 'fa' | 'en';
    /** When true (default), attach live market context pack to the LLM. */
    withContext?: boolean;
  }) {
    const symbol = (body.symbol || 'BTC-SWAP-USDT').toUpperCase();
    const lang = body.lang === 'en' ? 'en' : 'fa';
    const prompt =
      String(body.prompt ?? '').trim() ||
      (lang === 'fa'
        ? `استراتژی حرفه‌ای برای ${symbol}`
        : `Professional strategy for ${symbol}`);

    let packJson: Record<string, unknown> | null = null;
    if (body.withContext !== false) {
      try {
        const pack = await this.context.buildPack(symbol);
        packJson = pack.llmJson;
      } catch (err) {
        this.logger.warn(
          `generate context pack failed: ${(err as Error).message}`,
        );
      }
    }

    return this.generateFromPack({
      prompt,
      symbol,
      lang,
      packJson,
    });
  }

  /**
   * MEXC-style deploy brief from a concrete Spec — never a market essay.
   */
  private buildStrategyBrief(
    name: string,
    spec: AiStrategySpec,
    lang: 'fa' | 'en',
  ): string {
    const base =
      spec.symbol.replace(/-SWAP-.*$/i, '').replace(/USDT$/i, '') || 'BTC';
    const long =
      spec.labels?.longTrigger ||
      (lang === 'fa'
        ? `لانگ وقتی شرایط باز شدن برقرار شود`
        : `Go long when open conditions fire`);
    const short =
      spec.labels?.shortTrigger ||
      (lang === 'fa'
        ? `شورت وقتی شرایط باز شدن برقرار شود`
        : `Go short when open conditions fire`);
    const next =
      spec.sideMode === 'long'
        ? lang === 'fa'
          ? `پوزیشن بعدی: Long — ${long}`
          : `Next position: Long — ${long}`
        : spec.sideMode === 'short'
          ? lang === 'fa'
            ? `پوزیشن بعدی: Short — ${short}`
            : `Next position: Short — ${short}`
          : lang === 'fa'
            ? `پوزیشن بعدی: Long اگر ${long}؛ Short اگر ${short}`
            : `Next position: Long if ${long}; Short if ${short}`;

    if (lang === 'fa') {
      return [
        `${base} آماده است — استراتژی قابل‌اجرا (${spec.kind}).`,
        `• جفت: ${spec.symbol}`,
        `• منطق تریگر: ${spec.open?.logic || 'OR'}`,
        `• لانگ: ${long}`,
        `• شورت: ${short}`,
        `• ${next}`,
        `• اهرم: ${spec.leverage}x`,
        `• TP / SL (ROI): ${spec.close.tpRoiPct}% / ${spec.close.slRoiPct}%`,
        `• نام: ${name}`,
      ].join('\n');
    }
    return [
      `${base} setup is ready — deployable ${spec.kind} strategy.`,
      `• Pair: ${spec.symbol}`,
      `• Trigger logic: ${spec.open?.logic || 'OR'}`,
      `• Long: ${long}`,
      `• Short: ${short}`,
      `• ${next}`,
      `• Leverage: ${spec.leverage}x`,
      `• TP / SL (ROI): ${spec.close.tpRoiPct}% / ${spec.close.slRoiPct}%`,
      `• Name: ${name}`,
    ].join('\n');
  }

  private ensureTriggerLabels(
    spec: AiStrategySpec,
    lang: 'fa' | 'en',
  ): AiStrategySpec {
    const base =
      spec.symbol.replace(/-SWAP-.*$/i, '').replace(/USDT$/i, '') || 'BTC';
    const conds = spec.open?.conditions ?? [];
    const price = conds.find((c) => c.type === 'price_move');
    const news = conds.find(
      (c) => c.type === 'news_keyword' || c.type === 'vip_post',
    );
    const up = Number(price?.params?.upPct ?? 0.5) || 0.5;
    const down = Number(price?.params?.downPct ?? 0.5) || 0.5;
    const win = Number(
      price?.params?.windowMinutes ?? news?.params?.windowMinutes ?? 5,
    ) || 5;
    const kws = Array.isArray(news?.params?.keywords)
      ? (news!.params.keywords as string[]).slice(0, 4).join(', ')
      : '';

    let longTrigger = spec.labels?.longTrigger?.trim();
    let shortTrigger = spec.labels?.shortTrigger?.trim();
    if (!longTrigger || !shortTrigger) {
      if (lang === 'fa') {
        longTrigger =
          longTrigger ||
          (news
            ? `بعد از خبر/پست (${kws || 'کلیدواژه'})، اگر ${base} ظرف ${win}د +${up}% → لانگ`
            : `اگر ${base} ظرف ${win}د +${up}% → لانگ`);
        shortTrigger =
          shortTrigger ||
          (news
            ? `بعد از خبر/پست (${kws || 'کلیدواژه'})، اگر ${base} ظرف ${win}د −${down}% → شورت`
            : `اگر ${base} ظرف ${win}د −${down}% → شورت`);
      } else {
        longTrigger =
          longTrigger ||
          (news
            ? `After news/post (${kws || 'keyword'}), if ${base} +${up}% in ${win}m → Long`
            : `If ${base} +${up}% within ${win}m → Long`);
        shortTrigger =
          shortTrigger ||
          (news
            ? `After news/post (${kws || 'keyword'}), if ${base} −${down}% in ${win}m → Short`
            : `If ${base} −${down}% within ${win}m → Short`);
      }
    }
    return {
      ...spec,
      labels: {
        ...spec.labels,
        longTrigger,
        shortTrigger,
        title: spec.labels?.title || `${base} Strategy`,
      },
    };
  }

  private async generateFromPack(opts: {
    prompt: string;
    symbol: string;
    lang: 'fa' | 'en';
    packJson: Record<string, unknown> | null;
  }) {
    const { prompt, symbol, lang, packJson } = opts;
    const fallback = defaultEventSpec(symbol);
    fallback.labels = {
      ...fallback.labels,
      title: prompt.slice(0, 80),
    };

    const llm = await this.models.json<{
      name?: string;
      explanation?: string;
      nextPosition?: string;
      spec?: AiStrategySpec;
    }>(
      'analysis',
      lang === 'fa'
        ? `تو معمار استراتژی قابل‌اجرای CELORAX هستی (مثل MEXC AI Strategy)، نه تحلیل‌گر بازار.
ممنوع: مقاله تحلیل، پیش‌بینی مبهم، توصیه کلی «صبر کنید / مراقب باشید».
واجب: یک Spec اجرایی با تریگر باز/بسته و پوزیشن بعدی (Long/Short).
context فقط برای انتخاب پارامترهاست (اهرم، ٪حرکت، کلیدواژه خبر، TP/SL) — خروجی باید استراتژی باشد.
فقط JSON:
{"name":"نام کوتاه","nextPosition":"پوزیشن بعدی: Long اگر … / Short اگر …","explanation":"۲–۴ جمله کوتاه که setup آماده است + پارامترها (نه تحلیل)","spec":{kind,symbol,leverage,sideMode,open:{logic,conditions},close:{tpRoiPct,slRoiPct},labels:{title,longTrigger,shortTrigger}}}
kind: event_reaction|technical|price.
conditions.type: news_keyword|vip_post|price_move|breakout_scan|rsi.
labels.longTrigger و labels.shortTrigger باید جملهٔ تریگر شفاف باشند.
symbol = همان نماد دسک.`
        : `You are CELORAX deployable-strategy architect (MEXC AI Strategy style), NOT a market analyst.
Forbidden: essay analysis, vague forecasts, "wait and see" advice.
Required: an executable Spec with open/close triggers and the next position (Long/Short).
Use context only to pick parameters (leverage, move %, news keywords, TP/SL) — output must be a strategy.
JSON only:
{"name":"short name","nextPosition":"Next position: Long if … / Short if …","explanation":"2–4 short lines that the setup is ready + params (not analysis)","spec":{kind,symbol,leverage,sideMode,open:{logic,conditions},close:{tpRoiPct,slRoiPct},labels:{title,longTrigger,shortTrigger}}}
kinds: event_reaction|technical|price.
condition types: news_keyword|vip_post|price_move|breakout_scan|rsi.
labels.longTrigger / shortTrigger must be clear trigger sentences.
Keep the desk symbol.`,
      JSON.stringify({ prompt, symbol, context: packJson }),
      { maxTokens: 1100, temperature: 0.2 },
    );

    const llmSpec = (llm?.spec ?? {}) as Partial<AiStrategySpec>;
    let spec: AiStrategySpec = {
      ...fallback,
      ...llmSpec,
      symbol,
      leverage: Math.min(
        100,
        Math.max(1, Number(llmSpec.leverage ?? fallback.leverage) || 20),
      ),
      close: {
        tpRoiPct: Number(llmSpec.close?.tpRoiPct ?? 10) || 10,
        slRoiPct: Number(llmSpec.close?.slRoiPct ?? 10) || 10,
      },
      open: llmSpec.open ?? fallback.open,
      sideMode: llmSpec.sideMode ?? 'both',
      kind: llmSpec.kind ?? 'event_reaction',
      labels: {
        ...fallback.labels,
        ...(llmSpec.labels ?? {}),
        title: llm?.name || llmSpec.labels?.title || fallback.labels?.title,
      },
    };
    spec = this.ensureTriggerLabels(spec, lang);

    const name = llm?.name || spec.labels?.title || 'AI Strategy';
    const brief = this.buildStrategyBrief(name, spec, lang);
    const llmExpl = String(llm?.explanation || '').trim();
    const nextLine = String(llm?.nextPosition || '').trim();
    // Prefer structured brief; append nextPosition if model provided a good one.
    const explanation = [
      brief,
      nextLine && !brief.includes(nextLine) ? nextLine : '',
      // Keep a short LLM line only if it doesn't look like a long analysis essay.
      llmExpl && llmExpl.length < 280 && !/تحلیل|support|resistance|به نظر|I think/i.test(llmExpl)
        ? llmExpl
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      name,
      explanation,
      spec,
      source: llm ? 'ai' : 'rules',
    };
  }

  /**
   * Context pack → AI Spec → Lean backtest gate → arm_allowed | draft_only
   */
  async compose(
    user: User,
    body: {
      symbol?: string;
      prompt?: string;
      lang?: 'fa' | 'en';
      runLean?: boolean;
    },
  ) {
    const symbol = (body.symbol || 'BTC-SWAP-USDT').toUpperCase();
    const lang = body.lang === 'en' ? 'en' : 'fa';
    const runLean = body.runLean !== false;
    const prompt =
      String(body.prompt ?? '').trim() ||
      (lang === 'fa'
        ? `یک استراتژی قابل‌اجرا (مثل MEXC) برای ${symbol} بساز: تریگر باز Long/Short، پوزیشن بعدی، اهرم، TP/SL. تحلیل ننویس.`
        : `Build a deployable MEXC-style strategy for ${symbol}: open Long/Short triggers, next position, leverage, TP/SL. No market analysis essay.`);

    const pack = await this.context.buildPack(symbol);
    const generated = await this.generateFromPack({
      prompt,
      symbol,
      lang,
      packJson: pack.llmJson,
    });

    let lean: {
      runId: number;
      metrics: Record<string, unknown>;
      review: Record<string, unknown>;
    } | null = null;
    let leanError: string | null = null;
    let gate: 'arm_allowed' | 'draft_only' = 'draft_only';

    if (runLean) {
      try {
        const derived = [
          generated.name,
          generated.explanation,
          generated.spec.labels?.longTrigger,
          generated.spec.labels?.shortTrigger,
          `kind=${generated.spec.kind}`,
          `leverage=${generated.spec.leverage}`,
          `tpRoi=${generated.spec.close.tpRoiPct}`,
          `slRoi=${generated.spec.close.slRoiPct}`,
        ]
          .filter(Boolean)
          .join('\n');

        const pipe = await this.lean.runPipeline({
          prompt: derived,
          symbol: pack.leanSymbol,
          userId: user.id,
          fast: false,
        });
        lean = {
          runId: pipe.runId,
          metrics: pipe.backtest.metrics as unknown as Record<string, unknown>,
          review: pipe.review as unknown as Record<string, unknown>,
        };
        const verdict = String(pipe.review?.verdict || '');
        gate = verdict === 'reject' ? 'draft_only' : 'arm_allowed';
      } catch (err) {
        leanError = (err as Error).message;
        this.logger.warn(`compose lean failed: ${leanError}`);
        gate = 'draft_only';
      }
    } else {
      gate = 'arm_allowed';
    }

    return {
      packSummary: pack.packSummary,
      base: pack.base,
      leanSymbol: pack.leanSymbol,
      name: generated.name,
      explanation: generated.explanation,
      spec: generated.spec,
      lean,
      leanError,
      gate,
      source: 'compose' as const,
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
        ? `تو دستیار چت استراتژی CELORAX هستی (مثل MEXC-AI). کاربر سوال می‌پرسد یا استراتژی را اصلاح می‌کند.
جواب کوتاه و محاوره‌ای بده. اگر خواست تغییر پارامتر (اهرم، TP، SL، تریگر)، spec را به‌روز کن.
JSON: {"reply":"پاسخ کوتاه فارسی","spec":{...همان ساختار قبلی با تغییرات لازم}}
بدون مقاله تحلیل. symbol را عوض نکن.`
        : `You are CELORAX strategy chat (MEXC-AI style). User asks questions or refines the strategy.
Reply short and conversational. If they change params (leverage, TP, SL, triggers), update spec.
JSON: {"reply":"short reply","spec":{...same shape with needed changes}}
No market essay. Keep symbol.`,
      JSON.stringify({ message, spec: body.spec }),
      { maxTokens: 800, temperature: 0.3 },
    );

    const merged = llm?.spec
      ? ({ ...body.spec, ...llm.spec, symbol: body.spec.symbol } as AiStrategySpec)
      : body.spec;
    const spec = this.ensureTriggerLabels(
      {
        ...merged,
        symbol: body.spec.symbol,
        close: {
          tpRoiPct: Number(merged.close?.tpRoiPct ?? body.spec.close.tpRoiPct) || 10,
          slRoiPct: Number(merged.close?.slRoiPct ?? body.spec.close.slRoiPct) || 10,
        },
        labels: { ...body.spec.labels, ...merged.labels },
      },
      lang,
    );

    return {
      reply:
        llm?.reply ||
        (lang === 'fa'
          ? 'پارامترها به‌روز شد. اگر خواستی Confirm کن.'
          : 'Parameters updated. Confirm when ready.'),
      spec,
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
