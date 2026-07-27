import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull, Not } from 'typeorm';
import { User } from '../user/user.entity';
import { TelegramService } from '../telegram/telegram.service';
import { MailService } from './mail.service';
import { MarketGateway } from '../lbank/market.gateway';
import {
  betClosedEmail,
  betOpenedEmail,
  signalConfirmedEmail,
} from './trade-email.templates';
import { renderSignalBanner } from './signal-banner';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  /** Product desk + Telegram signal broadcasts are 30m only. */
  private static readonly TELEGRAM_SIGNAL_TF = '30';

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly telegram: TelegramService,
    private readonly mail: MailService,
    private readonly marketGateway: MarketGateway,
  ) {}

  private isTelegramSignalTf(resolution: string | number | null | undefined): boolean {
    return String(resolution ?? '') === NotificationService.TELEGRAM_SIGNAL_TF;
  }

  private parseNumericUserId(userId: string | number): number | null {
    if (typeof userId === 'number') return userId;
    if (typeof userId === 'string' && userId.startsWith('u:')) {
      const n = Number(userId.slice(2));
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(userId);
    return Number.isFinite(n) ? n : null;
  }

  private async findNotifiableUser(userId: string | number): Promise<User | null> {
    const id = this.parseNumericUserId(userId);
    if (id == null) return null;
    return this.users.findOne({ where: { id } });
  }

  private async listTelegramRecipients(): Promise<User[]> {
    return this.users.find({
      where: {
        telegramId: Not(IsNull()),
        notifyTelegram: true,
        isActive: true,
      },
    });
  }

  private async broadcastTelegram(text: string): Promise<void> {
    const list = await this.listTelegramRecipients();
    await Promise.all(
      list
        .filter((u) => u.telegramId)
        .map((u) => this.telegram.sendMessage(u.telegramId!, text)),
    );
  }

  private async broadcastTelegramPhoto(
    image: Buffer,
    caption: string,
    filename: string,
  ): Promise<void> {
    const list = await this.listTelegramRecipients();
    await Promise.all([
      this.telegram.sendPhotoToChannel(image, caption, filename),
      ...list
        .filter((u) => u.telegramId)
        .map((u) =>
          this.telegram.sendPhoto(u.telegramId!, image, caption, filename),
        ),
    ]);
  }

  private async broadcastEmail(
    subject: string,
    html: string,
  ): Promise<void> {
    const list = await this.users.find({
      where: { notifyEmail: true, isActive: true },
    });
    await Promise.all(
      list.map((u) => this.mail.send(u.email, subject, html)),
    );
  }

  async onSignalAlarm(data: {
    resolution: string;
    signalType: string;
    price: number;
  }): Promise<void> {
    if (!this.isTelegramSignalTf(data.resolution)) return;
    const text =
      `⚠ <b>Signal alarm</b>\n` +
      `${data.signalType} forming · ${data.resolution}m\n` +
      `Price: $${Number(data.price).toLocaleString()}`;
    try {
      await this.broadcastTelegram(text);
    } catch (err) {
      this.logger.warn(`alarm notify: ${(err as Error).message}`);
    }
  }

  async onSignalConfirmed(data: {
    signalId: number;
    resolution: string;
    signalType: string;
    entryPrice: number;
    symbol?: string;
    stopLoss?: number | null;
  }): Promise<void> {
    if (!this.isTelegramSignalTf(data.resolution)) return;
    const text =
      `✅ <b>Signal confirmed</b>\n` +
      `${data.signalType} · ${data.resolution}m\n` +
      `Entry: $${Number(data.entryPrice).toLocaleString()}\n` +
      `#${data.signalId}`;
    const mail = signalConfirmedEmail(data);
    try {
      const banner = await renderSignalBanner({
        kind: 'entry',
        symbol: data.symbol ?? 'btc_usdt',
        signalType: data.signalType,
        resolution: data.resolution,
        signalId: data.signalId,
        entryPrice: data.entryPrice,
        stopLoss: data.stopLoss ?? null,
      });
      await Promise.all([
        this.broadcastTelegramPhoto(
          banner,
          text,
          `signal-entry-${data.signalId}.png`,
        ),
        this.broadcastEmail(mail.subject, mail.html),
      ]);
    } catch (err) {
      this.logger.warn(`confirmed notify: ${(err as Error).message}`);
      try {
        await this.broadcastTelegram(text);
      } catch {
        /* ignore fallback failure */
      }
    }
  }

  async onSignalExited(data: {
    signalId: number;
    resolution: string;
    signalType: string;
    entryPrice: number;
    exitPrice: number;
    exitReason: string;
    pnlPercentage?: number | null;
    symbol?: string;
    pnlR?: number | null;
  }): Promise<void> {
    this.marketGateway.emitSignalExited(data);
    if (!this.isTelegramSignalTf(data.resolution)) return;
    const pct =
      data.pnlPercentage != null
        ? ` (${data.pnlPercentage >= 0 ? '+' : ''}${data.pnlPercentage.toFixed(2)}%)`
        : '';
    const text =
      `⏹ <b>Signal exited</b> (${data.exitReason})\n` +
      `${data.signalType} · ${data.resolution}m\n` +
      `$${Number(data.entryPrice).toLocaleString()} → $${Number(data.exitPrice).toLocaleString()}${pct}`;
    try {
      const banner = await renderSignalBanner({
        kind: 'exit',
        symbol: data.symbol ?? 'btc_usdt',
        signalType: data.signalType,
        resolution: data.resolution,
        signalId: data.signalId,
        entryPrice: data.entryPrice,
        exitPrice: data.exitPrice,
        exitReason: data.exitReason,
        pnlPercentage: data.pnlPercentage ?? null,
        pnlR: data.pnlR ?? null,
      });
      await this.broadcastTelegramPhoto(
        banner,
        text,
        `signal-exit-${data.signalId}.png`,
      );
    } catch (err) {
      this.logger.warn(`signal-exit notify: ${(err as Error).message}`);
      try {
        await this.broadcastTelegram(text);
      } catch {
        /* ignore fallback failure */
      }
    }
  }

  async onBetOpened(data: {
    betId: number;
    userId: string;
    resolution: string;
    signalType: string;
    entryPrice: number;
    amount?: number | null;
  }): Promise<void> {
    const user = await this.findNotifiableUser(data.userId);
    if (!user) return;

    const text =
      `🟢 <b>Trade opened</b>\n` +
      `${data.signalType} · ${data.resolution}m\n` +
      `Entry: $${Number(data.entryPrice).toLocaleString()}\n` +
      `Bet #${data.betId}`;

    const mail = betOpenedEmail({
      betId: data.betId,
      signalType: data.signalType,
      resolution: data.resolution,
      entryPrice: data.entryPrice,
      amount: data.amount,
    });

    try {
      if (user.notifyTelegram && user.telegramId) {
        await this.telegram.sendMessage(user.telegramId, text);
      }
      if (user.notifyEmail) {
        await this.mail.send(user.email, mail.subject, mail.html);
      }
    } catch (err) {
      this.logger.warn(`bet-opened notify: ${(err as Error).message}`);
    }
  }

  async onBetClosed(data: {
    betId: number;
    userId: string;
    resolution: string;
    signalType: string;
    entryPrice: number;
    exitPrice: number;
    status: string;
    realizedPnlUsd?: number | null;
    pnlPercentage?: number | null;
  }): Promise<void> {
    this.marketGateway.emitBetClosed({
      betId: data.betId,
      userId: data.userId,
      resolution: data.resolution,
      signalType: data.signalType,
      entryPrice: data.entryPrice,
      exitPrice: data.exitPrice,
      status: data.status,
      realizedPnlUsd: data.realizedPnlUsd ?? null,
      pnlPercentage: data.pnlPercentage ?? null,
    });

    const user = await this.findNotifiableUser(data.userId);
    if (!user) return;

    const pnl = Number(data.realizedPnlUsd ?? 0);
    const emoji = pnl >= 0 ? '💰' : '📉';
    const text =
      `${emoji} <b>Trade closed</b> · ${data.status}\n` +
      `${data.signalType} · ${data.resolution}m\n` +
      `PnL: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}` +
      (data.pnlPercentage != null
        ? ` (${data.pnlPercentage >= 0 ? '+' : ''}${data.pnlPercentage.toFixed(2)}%)`
        : '') +
      `\nBet #${data.betId}`;

    const mail = betClosedEmail({
      betId: data.betId,
      signalType: data.signalType,
      resolution: data.resolution,
      entryPrice: data.entryPrice,
      exitPrice: data.exitPrice,
      realizedPnlUsd: data.realizedPnlUsd,
      pnlPercentage: data.pnlPercentage,
      status: data.status,
    });

    try {
      if (user.notifyTelegram && user.telegramId) {
        await this.telegram.sendMessage(user.telegramId, text);
      }
      if (user.notifyEmail) {
        await this.mail.send(user.email, mail.subject, mail.html);
      }
    } catch (err) {
      this.logger.warn(`bet-closed notify: ${(err as Error).message}`);
    }
  }
}
