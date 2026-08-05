import { createHash } from 'crypto';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EmbeddingService } from './embedding.service';
import { QdrantService } from './qdrant.service';

export type KnowledgeDoc = {
  id?: string;
  title: string;
  body: string;
  locale?: 'fa' | 'en' | 'both';
  tags?: string[];
};

export type KnowledgeHit = {
  id: string;
  title: string;
  body: string;
  score: number;
  tags: string[];
};

const SEED_DOCS: KnowledgeDoc[] = [
  {
    title: 'کارمزد برداشت سولانا (SOL)',
    locale: 'fa',
    tags: ['withdraw', 'solana', 'fee'],
    body: 'برداشت SOL روی شبکه Solana معمولاً کارمزد شبکه بسیار پایین دارد. در CELORAX کارمزد برداشت از بخش Wallet → Withdraw نمایش داده می‌شود و قبل از تأیید قابل مشاهده است. همیشه شبکه را با کیف پول مقصد مطابقت دهید.',
  },
  {
    title: 'Solana (SOL) withdrawal fee',
    locale: 'en',
    tags: ['withdraw', 'solana', 'fee'],
    body: 'SOL withdrawals on Solana usually have a very low network fee. In CELORAX the exact fee is shown in Wallet → Withdraw before you confirm. Always match the destination wallet network.',
  },
  {
    title: 'راهنمای واریز کریپتو (On-chain Deposit)',
    locale: 'fa',
    tags: ['deposit', 'wallet', 'guide'],
    body: 'واریز آن‌چین مثل انتقال بانکی برای دارایی دیجیتال است: از کیف پول شخصی به آدرس CELORAX روی همان شبکه (مثلاً TRC20، BEP20، ERC20، Solana) ارسال کنید. انتخاب اشتباه شبکه ممکن است باعث از دست رفتن دارایی شود. پس از تأیید شبکه، موجودی به حساب اسپات اضافه می‌شود.',
  },
  {
    title: 'Crypto Deposit Guide',
    locale: 'en',
    tags: ['deposit', 'wallet', 'guide'],
    body: 'An on-chain deposit is like a bank transfer for digital assets. Send from your wallet to your CELORAX address on the matching network (TRC20, BEP20, ERC20, Solana, etc.). Wrong network selection can result in loss of funds. After network confirmations, balance appears in Spot.',
  },
  {
    title: 'معاملات فیوچرز و اهرم',
    locale: 'fa',
    tags: ['futures', 'leverage', 'risk'],
    body: 'در فیوچرز می‌توانید با اهرم Long یا Short بگیرید. اهرم بالاتر سود و زیان را چند برابر می‌کند و خطر لیکویید شدن را افزایش می‌دهد. همیشه حد ضرر بگذارید، سایز پوزیشن را مدیریت کنید و از Funding Rate غافل نشوید.',
  },
  {
    title: 'Futures trading & leverage',
    locale: 'en',
    tags: ['futures', 'leverage', 'risk'],
    body: 'Futures let you go Long or Short with leverage. Higher leverage amplifies both gains and losses and increases liquidation risk. Always use stop-loss, size positions carefully, and monitor funding rates.',
  },
  {
    title: 'احراز هویت (KYC)',
    locale: 'fa',
    tags: ['kyc', 'account'],
    body: 'برای افزایش سقف برداشت و دسترسی کامل به خدمات، احراز هویت (KYC) را از پنل حساب تکمیل کنید. مدارک شناسایی معتبر بارگذاری شود. تا تأیید KYC ممکن است محدودیت‌هایی روی برداشت اعمال شود.',
  },
  {
    title: 'Fear & Greed Index',
    locale: 'both',
    tags: ['sentiment', 'macro'],
    body: 'شاخص Fear & Greed احساسات بازار کریپتو را از Extreme Fear تا Extreme Greed نشان می‌دهد. مقادیر خیلی پایین اغلب با فرصت‌های خرید محتاطانه و مقادیر خیلی بالا با ریسک اصلاح همراه است. این شاخص سیگنال قطعی معامله نیست.',
  },
  {
    title: 'AI Bingo / Copilot چیست؟',
    locale: 'fa',
    tags: ['ai', 'copilot'],
    body: 'AI Bingo دستیار معاملاتی CELORAX است: خلاصه بازار، کارت‌های فرصت، چت چندنوبتی، و اتصال به داده زنده. برای دانش FAQ از Vector DB و برای اکشن‌های واقعی از MCP Tools استفاده می‌کند. توصیه مالی تضمینی نیست.',
  },
  {
    title: 'Supported networks',
    locale: 'en',
    tags: ['networks', 'deposit'],
    body: 'CELORAX supports major networks including TRC20, BEP20, ERC20, Polygon, Arbitrum, Base, and Solana for selected assets. Always copy the address shown for the selected network inside the Wallet page.',
  },
];

@Injectable()
export class KnowledgeService implements OnModuleInit {
  private readonly logger = new Logger(KnowledgeService.name);
  private vectorSize = 1536;
  private usingFallbackEmbed = false;

  constructor(
    private readonly qdrant: QdrantService,
    private readonly embeddings: EmbeddingService,
  ) {}

  async onModuleInit() {
    // Delay so Qdrant connect settles
    setTimeout(() => {
      void this.ensureSeeded().catch((e) =>
        this.logger.warn(`Knowledge seed: ${(e as Error).message}`),
      );
    }, 4_000);
  }

  async ensureSeeded(force = false): Promise<{ upserted: number; ready: boolean }> {
    if (!this.qdrant.isReady) {
      return { upserted: 0, ready: false };
    }

    // Probe embedding dim
    const probe = await this.embeddings.embedOne('celorax probe');
    this.vectorSize = probe.length;
    this.usingFallbackEmbed = this.vectorSize === this.embeddings.fallbackDim;

    const ok = await this.qdrant.ensureCollection(this.vectorSize);
    if (!ok) return { upserted: 0, ready: false };

    const client = this.qdrant.getClient()!;
    if (!force) {
      try {
        const count = await client.count(this.qdrant.collection, {
          exact: true,
        });
        if ((count.count ?? 0) >= SEED_DOCS.length) {
          return { upserted: 0, ready: true };
        }
      } catch {
        /* continue seed */
      }
    }

    const upserted = await this.upsertDocs(SEED_DOCS);
    this.logger.log(
      `Knowledge seeded ${upserted} docs (dim=${this.vectorSize}${this.usingFallbackEmbed ? ', local-embed' : ''})`,
    );
    return { upserted, ready: true };
  }

  async upsertDocs(docs: KnowledgeDoc[]): Promise<number> {
    if (!this.qdrant.isReady) return 0;
    const client = this.qdrant.getClient()!;
    const texts = docs.map((d) => `${d.title}\n${d.body}`);
    const vectors = await this.embeddings.embed(texts);
    if (vectors[0]?.length && vectors[0].length !== this.vectorSize) {
      this.vectorSize = vectors[0].length;
      await this.qdrant.ensureCollection(this.vectorSize);
    }

    const points = docs.map((d, i) => {
      const id =
        d.id ||
        createHash('sha1')
          .update(`${d.title}|${d.locale ?? 'both'}`)
          .digest('hex')
          .slice(0, 32);
      // Qdrant accepts UUID or unsigned int — use UUID-shaped hex
      const uuid = `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-a${id.slice(17, 20)}-${id.slice(20, 32)}`;
      return {
        id: uuid,
        vector: vectors[i],
        payload: {
          title: d.title,
          body: d.body,
          locale: d.locale ?? 'both',
          tags: d.tags ?? [],
        },
      };
    });

    await client.upsert(this.qdrant.collection, {
      wait: true,
      points,
    });
    return points.length;
  }

  async search(
    query: string,
    opts?: { limit?: number; locale?: string },
  ): Promise<KnowledgeHit[]> {
    if (!this.qdrant.isReady || !query.trim()) return [];
    const client = this.qdrant.getClient()!;
    const vector = await this.embeddings.embedOne(query);
    const limit = Math.min(8, Math.max(1, opts?.limit ?? 4));

    try {
      const res = await client.query(this.qdrant.collection, {
        query: vector,
        limit,
        with_payload: true,
      });
      const points = res.points ?? [];
      return points.map((h) => {
        const p = (h.payload ?? {}) as {
          title?: string;
          body?: string;
          tags?: string[];
        };
        return {
          id: String(h.id),
          title: p.title ?? '',
          body: p.body ?? '',
          score: h.score ?? 0,
          tags: p.tags ?? [],
        };
      });
    } catch (err) {
      this.logger.warn(`knowledge search: ${(err as Error).message}`);
      return [];
    }
  }

  /** Compact context block for LLM system prompt */
  async ragContext(query: string, locale?: string): Promise<string> {
    const hits = await this.search(query, { limit: 4, locale });
    if (!hits.length) return '';
    return hits
      .map(
        (h, i) =>
          `[KB${i + 1} score=${h.score.toFixed(3)}] ${h.title}\n${h.body}`,
      )
      .join('\n\n');
  }

  status() {
    return {
      qdrantReady: this.qdrant.isReady,
      collection: this.qdrant.collection,
      vectorSize: this.vectorSize,
      embeddingModel: this.embeddings.model,
      usingFallbackEmbed: this.usingFallbackEmbed,
    };
  }
}
