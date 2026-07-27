import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  forwardRef,
} from '@nestjs/common';
import { Bot, InlineKeyboard, InputFile } from 'grammy';
import { createHmac, createHash } from 'crypto';
import { AuthService } from '../auth/auth.service';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Bot | null = null;
  private started = false;
  private resolvedUsername = '';

  constructor(
    @Inject(forwardRef(() => AuthService))
    private readonly auth: AuthService,
  ) {}

  private get token(): string {
    return (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  get botUsername(): string {
    return (
      this.resolvedUsername ||
      (process.env.TELEGRAM_BOT_USERNAME ?? '').replace(/^@/, '') ||
      'celorax_bot'
    );
  }

  get webAppUrl(): string {
    if (process.env.TELEGRAM_WEBAPP_URL) {
      return process.env.TELEGRAM_WEBAPP_URL;
    }
    const base = (process.env.PUBLIC_APP_URL ?? 'https://celorax.com').replace(
      /\/?$/,
      '',
    );
    return `${base}/m`;
  }

  async onModuleInit() {
    if (!this.token) {
      this.logger.warn('TELEGRAM_BOT_TOKEN not set — bot disabled');
      return;
    }
    try {
      this.bot = new Bot(this.token);

      this.bot.command('start', async (ctx) => {
        const payload = (ctx.match ?? '').toString().trim();
        const from = ctx.from;
        const kb = new InlineKeyboard().webApp('Open CELORAX', this.webAppUrl);

        if (payload.startsWith('link_') && from) {
          const token = payload.slice('link_'.length);
          const result = await this.auth.completeTelegramLinkFromBot(
            token,
            String(from.id),
            from.username ?? null,
          );
          if (result.ok) {
            await ctx.reply(
              `✅ Telegram linked to <b>${result.email}</b>.\n\nYou will receive trade & signal alerts here.`,
              { parse_mode: 'HTML', reply_markup: kb },
            );
          } else {
            await ctx.reply(
              `❌ ${result.reason}\n\nOpen the site while logged into your email account and tap “Connect Telegram” again.`,
              { reply_markup: kb },
            );
          }
          return;
        }

        await ctx.reply(
          'Welcome to CELORAX.\n\nOpen the Mini App, or link this chat to your email account from the trading desk (Connect Telegram).',
          { reply_markup: kb },
        );
      });

      this.bot.catch((err) => {
        this.logger.warn(`Bot error: ${err.message}`);
      });

      void this.bot.start({
        onStart: (info) => {
          this.started = true;
          this.resolvedUsername = info.username ?? '';
          this.logger.log(
            `Telegram bot @${info.username} started · WebApp ${this.webAppUrl}`,
          );
        },
      });
    } catch (err) {
      this.logger.error(`Failed to start bot: ${(err as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.bot && this.started) {
      try {
        await this.bot.stop();
      } catch {
        /* ignore */
      }
    }
  }

  private get channelChatId(): string {
    return (process.env.TELEGRAM_CHAT_ID ?? '').trim();
  }

  async sendMessage(telegramId: string, text: string): Promise<boolean> {
    if (!this.bot || !telegramId) return false;
    try {
      await this.bot.api.sendMessage(telegramId, text, {
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `TG send to ${telegramId} failed: ${(err as Error).message}`,
      );
      return false;
    }
  }

  async sendPhoto(
    chatId: string,
    image: Buffer,
    caption?: string,
    filename = 'signal.png',
  ): Promise<boolean> {
    if (!this.bot || !chatId || !image?.length) return false;
    try {
      await this.bot.api.sendPhoto(chatId, new InputFile(image, filename), {
        caption: caption || undefined,
        parse_mode: caption ? 'HTML' : undefined,
      });
      return true;
    } catch (err) {
      this.logger.warn(
        `TG photo to ${chatId} failed: ${(err as Error).message}`,
      );
      return false;
    }
  }

  async sendPhotoToChannel(
    image: Buffer,
    caption?: string,
    filename = 'signal.png',
  ): Promise<boolean> {
    const chatId = this.channelChatId;
    if (!chatId) {
      this.logger.warn('TELEGRAM_CHAT_ID not set — channel photo skipped');
      return false;
    }
    return this.sendPhoto(chatId, image, caption, filename);
  }

  /**
   * Validate Telegram WebApp initData (HMAC-SHA256).
   */
  validateInitData(initData: string, maxAgeSec = 86400): {
    ok: boolean;
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    };
    authDate?: number;
  } {
    if (!this.token || !initData) return { ok: false };

    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return { ok: false };
    params.delete('hash');

    const dataCheckString = [...params.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = createHmac('sha256', 'WebAppData')
      .update(this.token)
      .digest();
    const calculated = createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    if (calculated !== hash) return { ok: false };

    const authDate = Number(params.get('auth_date') ?? 0);
    if (
      maxAgeSec > 0 &&
      (!authDate || Date.now() / 1000 - authDate > maxAgeSec)
    ) {
      return { ok: false };
    }

    let user: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
    } | undefined;
    const userRaw = params.get('user');
    if (userRaw) {
      try {
        user = JSON.parse(userRaw);
      } catch {
        return { ok: false };
      }
    }
    return { ok: true, user, authDate };
  }

  /** Telegram Login Widget payload validation. */
  validateLoginWidget(payload: {
    id: number;
    first_name?: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
    auth_date: number;
    hash: string;
  }): boolean {
    if (!this.token) return false;
    const { hash, ...rest } = payload;
    const dataCheckString = Object.keys(rest)
      .sort()
      .filter((k) => (rest as any)[k] != null && (rest as any)[k] !== '')
      .map((k) => `${k}=${(rest as any)[k]}`)
      .join('\n');

    const secretKey = createHash('sha256').update(this.token).digest();
    const calculated = createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');
    if (calculated !== hash) return false;

    const maxAge = 86400;
    if (Date.now() / 1000 - payload.auth_date > maxAge) return false;
    return true;
  }
}
