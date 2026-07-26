import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  private getTransporter(): Transporter | null {
    const host =
      process.env.SMTP_HOST ??
      (process.env.GMAIL_USER ? 'smtp.gmail.com' : undefined);
    const user = process.env.SMTP_USER ?? process.env.GMAIL_USER;
    const pass = process.env.SMTP_PASS ?? process.env.GMAIL_APP_PASSWORD;
    if (!host || !user || !pass) return null;

    if (!this.transporter) {
      const port = Number(process.env.SMTP_PORT ?? '465');
      const secure = (process.env.SMTP_SECURE ?? 'true') === 'true';
      const rejectUnauthorized =
        (process.env.SMTP_TLS_REJECT_UNAUTHORIZED ?? 'true') === 'true';
      const servername =
        host === '127.0.0.1' || host === 'localhost'
          ? 'mail.celorax.com'
          : host;
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        tls: { rejectUnauthorized, servername },
      });
    }
    return this.transporter;
  }

  async send(to: string, subject: string, html: string): Promise<boolean> {
    const transporter = this.getTransporter();
    if (!transporter) {
      this.logger.warn('SMTP not configured — skipping email');
      return false;
    }
    if (!to || to.endsWith('@telegram.local')) {
      return false;
    }

    const fromAddr = process.env.MAIL_FROM ?? process.env.SMTP_USER ?? 'info@celorax.com';
    const fromName = process.env.MAIL_FROM_NAME ?? 'CELORAX';

    try {
      await transporter.sendMail({
        from: `"${fromName}" <${fromAddr}>`,
        to,
        subject,
        html,
      });
      return true;
    } catch (err) {
      this.logger.warn(`Email failed to ${to}: ${(err as Error).message}`);
      return false;
    }
  }
}
