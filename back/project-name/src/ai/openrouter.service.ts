import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError, type AxiosInstance } from 'axios';
import type { OpenRouterResponse } from './dto/ai.dto';

export type AiProvider = 'deepseek' | 'openrouter';

/**
 * OpenAI-compatible chat client.
 * Prefers DeepSeek when DEEPSEEK_API_KEY is set; otherwise OpenRouter.
 */
@Injectable()
export class OpenRouterService {
  private readonly logger = new Logger(OpenRouterService.name);
  private readonly provider: AiProvider;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly defaultModel: string;
  private readonly siteName: string;
  private readonly siteUrl: string;
  /** Bypass broken HTTP(S)_PROXY env (Cursor sandbox / stale local proxies). */
  private readonly http: AxiosInstance;

  constructor(private readonly config: ConfigService) {
    const deepseekKey = (
      this.config.get<string>('DEEPSEEK_API_KEY') ?? ''
    ).trim();
    const openrouterKey = (
      this.config.get<string>('OPENROUTER_API_KEY') ?? ''
    ).trim();
    const prefer = (
      this.config.get<string>('AI_PROVIDER') ?? ''
    )
      .trim()
      .toLowerCase();

    const useOpenRouter =
      prefer === 'openrouter'
        ? Boolean(openrouterKey)
        : prefer === 'deepseek'
          ? false
          : !deepseekKey && Boolean(openrouterKey);

    if (useOpenRouter && openrouterKey) {
      this.provider = 'openrouter';
      this.apiKey = openrouterKey;
      this.baseUrl = (
        this.config.get<string>('OPENROUTER_BASE_URL') ??
        'https://openrouter.ai/api/v1'
      ).replace(/\/$/, '');
      this.defaultModel =
        this.config.get<string>('OPENROUTER_MODEL') ??
        'deepseek/deepseek-v4-flash-0731';
    } else if (deepseekKey) {
      this.provider = 'deepseek';
      this.apiKey = deepseekKey;
      this.baseUrl = (
        this.config.get<string>('DEEPSEEK_BASE_URL') ??
        'https://api.deepseek.com'
      ).replace(/\/$/, '');
      this.defaultModel =
        this.config.get<string>('DEEPSEEK_MODEL') ?? 'deepseek-v4-flash';
    } else {
      this.provider = 'openrouter';
      this.apiKey = openrouterKey;
      this.baseUrl = (
        this.config.get<string>('OPENROUTER_BASE_URL') ??
        'https://openrouter.ai/api/v1'
      ).replace(/\/$/, '');
      this.defaultModel =
        this.config.get<string>('OPENROUTER_MODEL') ??
        'deepseek/deepseek-v4-flash-0731';
    }

    this.siteName = this.config.get<string>('OPENROUTER_SITE_NAME', 'CELORAX');
    this.siteUrl = this.config.get<string>(
      'OPENROUTER_SITE_URL',
      'http://localhost:3000',
    );

    this.http = axios.create({
      timeout: 120_000,
      proxy: false,
      // Don't inherit process HTTP_PROXY / HTTPS_PROXY (often points at a dead local port).
      transitional: { clarifyTimeoutError: true },
    });

    if (!this.apiKey) {
      this.logger.warn(
        'No DEEPSEEK_API_KEY or OPENROUTER_API_KEY — AI analysis will not work.',
      );
    } else {
      this.logger.log(
        `AI provider=${this.provider} model=${this.defaultModel} base=${this.baseUrl}`,
      );
    }
  }

  get isConfigured(): boolean {
    return !!this.apiKey;
  }

  get model(): string {
    return this.defaultModel;
  }

  get providerName(): AiProvider {
    return this.provider;
  }

  /** Reasoning models sometimes put text outside `message.content`. */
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
    const parts: string[] = [];
    const raw = message.content;
    if (typeof raw === 'string' && raw.trim()) parts.push(raw.trim());
    if (Array.isArray(raw)) {
      const joined = raw
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (joined) parts.push(joined);
    }
    if (typeof message.reasoning === 'string' && message.reasoning.trim()) {
      parts.push(message.reasoning.trim());
    }
    if (
      typeof message.reasoning_content === 'string' &&
      message.reasoning_content.trim()
    ) {
      parts.push(message.reasoning_content.trim());
    }
    if (parts.length === 0) return '';
    const withSignal = parts.find((p) => /"signal"\s*:/.test(p));
    if (withSignal) return withSignal;
    const withBrace = parts.find((p) => p.includes('{'));
    if (withBrace) return withBrace;
    return parts.join('\n');
  }

  private chatCompletionsUrl(): string {
    // DeepSeek: https://api.deepseek.com/chat/completions
    // OpenRouter: https://openrouter.ai/api/v1/chat/completions
    if (this.baseUrl.endsWith('/v1')) {
      return `${this.baseUrl}/chat/completions`;
    }
    return `${this.baseUrl}/chat/completions`;
  }

  async chat(
    messages: Array<{
      role: 'system' | 'user' | 'assistant' | 'tool';
      content: string | null;
      tool_call_id?: string;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    }>,
    options: {
      model?: string;
      maxTokens?: number;
      temperature?: number;
      responseFormat?: { type: 'json_object' | 'text' };
      tools?: Array<{
        type: 'function';
        function: {
          name: string;
          description: string;
          parameters: Record<string, unknown>;
        };
      }>;
      toolChoice?: 'auto' | 'none' | 'required';
    } = {},
  ): Promise<{
    content: string;
    toolCalls: Array<{
      id: string;
      type: 'function';
      function: { name: string; arguments: string };
    }>;
    finishReason: string | null;
    usage: {
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
    };
    model: string;
  }> {
    if (!this.apiKey) {
      throw new Error('AI API key is not configured');
    }

    const model = options.model ?? this.defaultModel;
    const maxTokens = options.maxTokens ?? 4096;
    const temperature = options.temperature ?? 0.3;

    this.logger.log(
      `${this.provider} request → model=${model}, messages=${messages.length}, maxTokens=${maxTokens}, tools=${options.tools?.length ?? 0}`,
    );

    const body: Record<string, unknown> = {
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
    };

    if (options.responseFormat) {
      body.response_format = options.responseFormat;
    }
    if (options.tools?.length) {
      body.tools = options.tools;
      body.tool_choice = options.toolChoice ?? 'auto';
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
    if (this.provider === 'openrouter') {
      headers['HTTP-Referer'] = this.siteUrl;
      headers['X-Title'] = this.siteName;
    }

    try {
      const startTime = Date.now();
      const res = await this.http.post<OpenRouterResponse>(
        this.chatCompletionsUrl(),
        body,
        {
          headers,
          timeout: 120_000,
          proxy: false,
        },
      );

      const elapsed = Date.now() - startTime;
      const data = res.data;
      const choice = data.choices?.[0];
      const toolCalls = choice?.message?.tool_calls ?? [];
      const content = this.extractMessageContent(
        choice?.message
          ? {
              content: choice.message.content ?? undefined,
              reasoning: choice.message.reasoning,
              reasoning_content: choice.message.reasoning_content,
            }
          : undefined,
      );
      const finishReason = choice?.finish_reason ?? null;

      if (!content && !toolCalls.length) {
        throw new Error(`Empty response from ${this.provider} (model: ${model})`);
      }

      this.logger.log(
        `${this.provider} response ← model=${data.model}, tokens=${data.usage?.total_tokens ?? '?'}, finish=${finishReason}, tools=${toolCalls.length}, elapsed=${elapsed}ms`,
      );

      return {
        content: content || '',
        toolCalls,
        finishReason,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
          totalTokens: data.usage?.total_tokens ?? 0,
        },
        model: data.model ?? model,
      };
    } catch (err) {
      const axErr = err as AxiosError<{
        error?: { message?: string; code?: number | string };
      }>;
      const status = axErr.response?.status;
      const apiError = axErr.response?.data?.error;
      const msg = apiError?.message ?? axErr.message;

      if (
        this.provider === 'openrouter' &&
        model === 'tencent/hy3:free' &&
        (status === 404 || /unavailable for free/i.test(msg))
      ) {
        this.logger.warn(
          `Model ${model} unavailable — retrying with paid slug tencent/hy3`,
        );
        return this.chat(messages, { ...options, model: 'tencent/hy3' });
      }

      this.logger.error(
        `${this.provider} error [${status ?? 'no-status'}]: ${msg}`,
      );
      throw new Error(`${this.provider} API error: ${msg}`);
    }
  }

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

  async listModels(): Promise<
    Array<{
      id: string;
      name: string;
      contextLength: number;
      pricing: Record<string, string>;
    }>
  > {
    if (this.provider === 'deepseek') {
      return [
        {
          id: 'deepseek-v4-flash',
          name: 'DeepSeek V4 Flash',
          contextLength: 128000,
          pricing: {},
        },
        {
          id: 'deepseek-v4-pro',
          name: 'DeepSeek V4 Pro',
          contextLength: 128000,
          pricing: {},
        },
      ];
    }

    try {
      const res = await this.http.get(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        timeout: 10_000,
        proxy: false,
      });
      const models =
        (
          res.data as {
            data: Array<{
              id: string;
              name: string;
              context_length?: number;
              pricing?: Record<string, string>;
            }>;
          }
        ).data ?? [];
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
