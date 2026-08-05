import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosInstance } from 'axios';

/**
 * OpenAI-compatible embeddings via OpenRouter (or local fallback hashing).
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly http: AxiosInstance;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  readonly model: string;
  /** Fallback local dim when remote embeddings fail */
  readonly fallbackDim = 384;

  constructor(private readonly config: ConfigService) {
    this.apiKey = (
      this.config.get<string>('OPENROUTER_API_KEY') ??
      this.config.get<string>('DEEPSEEK_API_KEY') ??
      ''
    ).trim();
    this.baseUrl = (
      this.config.get<string>('OPENROUTER_BASE_URL') ??
      'https://openrouter.ai/api/v1'
    ).replace(/\/$/, '');
    this.model =
      this.config.get<string>('OPENROUTER_EMBEDDING_MODEL') ??
      'openai/text-embedding-3-small';
    this.http = axios.create({
      timeout: 60_000,
      proxy: false,
      validateStatus: () => true,
    });
  }

  get dimHint(): number {
    // text-embedding-3-small = 1536
    return 1536;
  }

  async embed(texts: string[]): Promise<number[][]> {
    const cleaned = texts.map((t) => String(t || '').slice(0, 8000));
    if (!cleaned.length) return [];

    if (this.apiKey) {
      try {
        const res = await this.http.post(
          `${this.baseUrl}/embeddings`,
          { model: this.model, input: cleaned },
          {
            headers: {
              Authorization: `Bearer ${this.apiKey}`,
              'Content-Type': 'application/json',
              'HTTP-Referer':
                this.config.get<string>('OPENROUTER_SITE_URL') ??
                'http://localhost:3000',
              'X-Title':
                this.config.get<string>('OPENROUTER_SITE_NAME') ?? 'CELORAX',
            },
            proxy: false,
          },
        );
        if (res.status < 400 && Array.isArray(res.data?.data)) {
          const rows = res.data.data as Array<{
            embedding: number[];
            index: number;
          }>;
          rows.sort((a, b) => a.index - b.index);
          return rows.map((r) => r.embedding);
        }
        this.logger.warn(
          `Embedding API ${res.status}: ${JSON.stringify(res.data?.error ?? res.data).slice(0, 200)}`,
        );
      } catch (err) {
        this.logger.warn(`Embedding failed: ${(err as Error).message}`);
      }
    }

    // Deterministic local fallback so RAG still works offline
    return cleaned.map((t) => this.localEmbed(t));
  }

  async embedOne(text: string): Promise<number[]> {
    const [v] = await this.embed([text]);
    return v;
  }

  /** Simple hashing embedding — not semantic-quality, but keeps pipeline alive */
  private localEmbed(text: string): number[] {
    const dim = this.fallbackDim;
    const vec = new Array<number>(dim).fill(0);
    const tokens = text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
    for (const tok of tokens) {
      let h = 2166136261;
      for (let i = 0; i < tok.length; i++) {
        h ^= tok.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % dim;
      vec[idx] += 1;
      vec[(idx + 17) % dim] += 0.5;
    }
    const norm = Math.sqrt(vec.reduce((s, x) => s + x * x, 0)) || 1;
    return vec.map((x) => x / norm);
  }
}
