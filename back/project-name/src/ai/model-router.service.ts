import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OpenRouterService } from './openrouter.service';

export type ModelTask =
  | 'news'
  | 'translate'
  | 'analysis'
  | 'reasoning'
  | 'optimize'
  | 'default';

/**
 * Routes LLM calls by task to cheaper/specialized OpenRouter models.
 * Falls back to OpenRouterService default when a task model is unset.
 */
@Injectable()
export class ModelRouterService {
  private readonly logger = new Logger(ModelRouterService.name);
  private readonly map: Record<ModelTask, string>;

  constructor(
    private readonly config: ConfigService,
    private readonly openRouter: OpenRouterService,
  ) {
    const def = this.openRouter.model;
    this.map = {
      news:
        this.config.get<string>('AI_MODEL_NEWS')?.trim() ||
        'deepseek/deepseek-v4-flash-0731',
      translate:
        this.config.get<string>('AI_MODEL_TRANSLATE')?.trim() ||
        'qwen/qwen-2.5-72b-instruct',
      analysis:
        this.config.get<string>('AI_MODEL_ANALYSIS')?.trim() ||
        'openai/gpt-4.1-mini',
      reasoning:
        this.config.get<string>('AI_MODEL_REASONING')?.trim() ||
        'anthropic/claude-sonnet-4',
      optimize:
        this.config.get<string>('AI_MODEL_OPTIMIZE')?.trim() ||
        'deepseek/deepseek-v4-flash-0731',
      default: def,
    };
    this.logger.log(
      `Model router: news=${this.map.news} translate=${this.map.translate} analysis=${this.map.analysis} reasoning=${this.map.reasoning}`,
    );
  }

  resolve(task: ModelTask): string {
    return this.map[task] || this.map.default;
  }

  catalog() {
    return { ...this.map, configured: this.openRouter.isConfigured };
  }

  async chat(
    task: ModelTask,
    messages: Parameters<OpenRouterService['chat']>[0],
    options?: Omit<NonNullable<Parameters<OpenRouterService['chat']>[1]>, 'model'> & {
      model?: string;
    },
  ) {
    const model = options?.model || this.resolve(task);
    return this.openRouter.chat(messages, { ...options, model });
  }

  async json<T extends Record<string, unknown>>(
    task: ModelTask,
    system: string,
    user: string,
    opts?: { maxTokens?: number; temperature?: number },
  ): Promise<T | null> {
    if (!this.openRouter.isConfigured) return null;
    try {
      const res = await this.chat(
        task,
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        {
          maxTokens: opts?.maxTokens ?? 900,
          temperature: opts?.temperature ?? 0.25,
          responseFormat: { type: 'json_object' },
        },
      );
      return JSON.parse(res.content) as T;
    } catch (err) {
      this.logger.warn(`router json ${task}: ${(err as Error).message}`);
      return null;
    }
  }
}
