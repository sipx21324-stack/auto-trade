import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError } from 'axios';
import type { OpenRouterResponse } from './dto/ai.dto';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

@Injectable()
export class OpenRouterService {
  private readonly logger = new Logger(OpenRouterService.name);
  private readonly apiKey: string;
  private readonly defaultModel: string;
  private readonly siteName: string;
  private readonly siteUrl: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('OPENROUTER_API_KEY', '');
    this.defaultModel = this.config.get<string>(
      'OPENROUTER_MODEL',
      'tencent/hy3:free',
    );
    this.siteName = this.config.get<string>('OPENROUTER_SITE_NAME', 'CELORAX');
    this.siteUrl = this.config.get<string>('OPENROUTER_SITE_URL', 'http://localhost:3000');

    if (!this.apiKey) {
      this.logger.warn(
        'OPENROUTER_API_KEY is not set — AI analysis will not work.',
      );
    }
  }

  get isConfigured(): boolean {
    return !!this.apiKey;
  }

  get model(): string {
    return this.defaultModel;
  }

  /** Hy3 / reasoning models sometimes put text outside `message.content`. */
  private extractMessageContent(
    message:
      | {
          content?: string | Array<{ type?: string; text?: string }>;
          reasoning?: string;
          reasoning_content?: string;
        }
      | undefined,
  ): string {
    if (!message) return '';
    const raw = message.content;
    if (typeof raw === 'string' && raw.trim()) return raw.trim();
    if (Array.isArray(raw)) {
      const joined = raw
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
    if (typeof message.reasoning === 'string' && message.reasoning.trim()) {
      return message.reasoning.trim();
    }
    if (
      typeof message.reasoning_content === 'string' &&
      message.reasoning_content.trim()
    ) {
      return message.reasoning_content.trim();
    }
    return '';
  }

  /**
   * Send a chat completion request to OpenRouter.
   */
  async chat(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options: {
      model?: string;
      maxTokens?: number;
      temperature?: number;
      responseFormat?: { type: 'json_object' | 'text' };
    } = {},
  ): Promise<{ content: string; usage: { promptTokens: number; completionTokens: number; totalTokens: number }; model: string }> {
    if (!this.apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured');
    }

    const model = options.model ?? this.defaultModel;
    const maxTokens = options.maxTokens ?? 4096;
    const temperature = options.temperature ?? 0.3;

    this.logger.log(`OpenRouter request → model=${model}, messages=${messages.length}, maxTokens=${maxTokens}`);

    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
    };

    if (options.responseFormat) {
      body.response_format = options.responseFormat;
    }

    try {
      const startTime = Date.now();
      const res = await axios.post<OpenRouterResponse>(
        `${OPENROUTER_BASE}/chat/completions`,
        body,
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': this.siteUrl,
            'X-Title': this.siteName,
          },
          timeout: 120_000, // 2 min timeout for long analyses
        },
      );

      const elapsed = Date.now() - startTime;
      const data = res.data;
      const choice = data.choices?.[0];
      const content = this.extractMessageContent(choice?.message);

      if (!content) {
        throw new Error(`Empty response from OpenRouter (model: ${model})`);
      }

      this.logger.log(
        `OpenRouter response ← model=${data.model}, tokens=${data.usage?.total_tokens ?? '?'}, elapsed=${elapsed}ms`,
      );

      return {
        content,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
          totalTokens: data.usage?.total_tokens ?? 0,
        },
        model: data.model,
      };
    } catch (err) {
      const axErr = err as AxiosError<{ error?: { message?: string; code?: number } }>;
      const status = axErr.response?.status;
      const apiError = axErr.response?.data?.error;
      const msg = apiError?.message ?? axErr.message;

      // Free Hy3 slug retired → paid slug
      if (
        model === 'tencent/hy3:free' &&
        (status === 404 || /unavailable for free/i.test(msg))
      ) {
        this.logger.warn(
          `Model ${model} unavailable — retrying with paid slug tencent/hy3`,
        );
        return this.chat(messages, { ...options, model: 'tencent/hy3' });
      }

      this.logger.error(`OpenRouter error [${status ?? 'no-status'}]: ${msg}`);
      throw new Error(`OpenRouter API error: ${msg}`);
    }
  }

  /**
   * Send a single user prompt (wraps in messages array).
   */
  async prompt(
    systemPrompt: string,
    userPrompt: string,
    options: {
      model?: string;
      maxTokens?: number;
      temperature?: number;
      responseFormat?: { type: 'json_object' | 'text' };
    } = {},
  ) {
    return this.chat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      options,
    );
  }

  /**
   * List available models from OpenRouter (useful for frontend model picker).
   */
  async listModels(): Promise<Array<{ id: string; name: string; contextLength: number; pricing: Record<string, string> }>> {
    try {
      const res = await axios.get(`${OPENROUTER_BASE}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        timeout: 10_000,
      });
      const models = (res.data as { data: Array<{ id: string; name: string; context_length?: number; pricing?: Record<string, string> }> }).data ?? [];
      return models.map((m) => ({
        id: m.id,
        name: m.name,
        contextLength: m.context_length ?? 0,
        pricing: m.pricing ?? {},
      }));
    } catch (err) {
      this.logger.error(`Failed to list models: ${(err as Error).message}`);
      return [];
    }
  }
}
