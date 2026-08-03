import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../user/user.entity';
import { ADMIN_SLUGS, SUPPORT_SLUGS } from '../auth/role-slugs';
import { MailService } from './mail.service';
import {
  fundingRequestAdminEmail,
  supportMessageAdminEmail,
  tomanChargeAdminEmail,
} from './admin-alert.templates';

@Injectable()
export class AdminAlertService {
  private readonly logger = new Logger(AdminAlertService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly mail: MailService,
  ) {}

  /** Extra addresses from env: ADMIN_ALERT_EMAILS=a@x.com,b@y.com */
  private extraEmails(): string[] {
    const raw = process.env.ADMIN_ALERT_EMAILS ?? '';
    return raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.includes('@') && !s.endsWith('@telegram.local'));
  }

  private async emailsForSlugs(slugs: readonly string[]): Promise<string[]> {
    const rows = await this.users
      .createQueryBuilder('u')
      .leftJoin('u.role', 'role')
      .where('u.isActive = true')
      .andWhere('role.slug IN (:...slugs)', { slugs: [...slugs] })
      .select(['u.id', 'u.email'])
      .getMany();

    const set = new Set<string>();
    for (const u of rows) {
      const e = String(u.email ?? '')
        .trim()
        .toLowerCase();
      if (e && e.includes('@') && !e.endsWith('@telegram.local')) set.add(e);
    }
    for (const e of this.extraEmails()) set.add(e);
    return [...set];
  }

  private async sendTo(
    recipients: string[],
    subject: string,
    html: string,
  ): Promise<void> {
    if (recipients.length === 0) {
      this.logger.warn(`Admin alert skipped (no recipients): ${subject}`);
      return;
    }
    await Promise.all(
      recipients.map(async (to) => {
        const ok = await this.mail.send(to, subject, html);
        if (!ok) {
          this.logger.warn(`Admin alert email failed → ${to}: ${subject}`);
        }
      }),
    );
  }

  /** Fire-and-forget wrapper */
  private queue(label: string, work: () => Promise<void>) {
    void work().catch((err) =>
      this.logger.warn(
        `Admin alert ${label} failed: ${(err as Error).message}`,
      ),
    );
  }

  notifyFundingRequest(data: {
    userName: string;
    userEmail: string;
    userId: number;
    planId: string;
    capital: string;
    entryFee: string;
    challengeId: number;
  }) {
    this.queue('funding', async () => {
      const to = await this.emailsForSlugs(ADMIN_SLUGS);
      const { subject, html } = fundingRequestAdminEmail(data);
      await this.sendTo(to, subject, html);
    });
  }

  notifyTomanCharge(data: {
    kind: 'started' | 'paid';
    userName: string;
    userEmail: string;
    userId: number;
    paymentId: number;
    accountId: number;
    amountToman: number;
    creditAsset: string;
    creditAmount: number;
    creditUsdt: number;
    refId?: string | null;
  }) {
    this.queue(`toman:${data.kind}`, async () => {
      const to = await this.emailsForSlugs(ADMIN_SLUGS);
      const { subject, html } = tomanChargeAdminEmail(data);
      await this.sendTo(to, subject, html);
    });
  }

  notifySupportMessage(data: {
    kind: 'ticket' | 'reply';
    userName: string;
    userEmail: string;
    userId: number;
    ticketId: number;
    subject: string;
    body: string;
  }) {
    this.queue(`support:${data.kind}`, async () => {
      // Support role should also get chat alerts
      const to = await this.emailsForSlugs(SUPPORT_SLUGS);
      const { subject, html } = supportMessageAdminEmail(data);
      await this.sendTo(to, subject, html);
    });
  }
}
