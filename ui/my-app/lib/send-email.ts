import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/** Prefer custom/Mailcow SMTP; fall back to legacy Gmail env vars. */
function smtpConfig() {
  const host =
    process.env.SMTP_HOST ??
    (process.env.GMAIL_USER ? "smtp.gmail.com" : undefined);
  const port = Number(process.env.SMTP_PORT ?? "465");
  const secure = (process.env.SMTP_SECURE ?? "true") === "true";
  const user = process.env.SMTP_USER ?? process.env.GMAIL_USER;
  const pass = process.env.SMTP_PASS ?? process.env.GMAIL_APP_PASSWORD;
  const from = process.env.MAIL_FROM ?? user ?? "info@celorax.com";
  const fromName = process.env.MAIL_FROM_NAME ?? "CELORAX";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://celorax.com";
  // Mailcow ships a self-signed cert until LE/ACME is enabled.
  const rejectUnauthorized =
    (process.env.SMTP_TLS_REJECT_UNAUTHORIZED ?? "true") === "true";

  return { host, port, secure, user, pass, from, fromName, appUrl, rejectUnauthorized };
}

function requireSmtp(host?: string, user?: string, pass?: string): void {
  if (!host || !user || !pass) {
    throw new Error(
      "SMTP_HOST, SMTP_USER, and SMTP_PASS must be set (Mailcow / SMTP).",
    );
  }
}

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  const { host, port, secure, user, pass, rejectUnauthorized } = smtpConfig();
  requireSmtp(host, user, pass);

  if (!transporter) {
    const servername =
      host === "127.0.0.1" || host === "localhost"
        ? "mail.celorax.com"
        : host;
    transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      tls: { rejectUnauthorized, servername },
    });
  }
  return transporter;
}

const fromHeader = () => {
  const { from, fromName } = smtpConfig();
  return `"${fromName}" <${from}>`;
};

export async function sendVerificationEmail(
  to: string,
  name: string,
  token: string,
  code: string,
): Promise<void> {
  const { appUrl } = smtpConfig();
  const verifyUrl = `${appUrl}/verify?token=${encodeURIComponent(token)}`;

  await getTransporter().sendMail({
    from: fromHeader(),
    to,
    subject: "Verify your email — CELORAX",
    html: `
      <!DOCTYPE html>
      <html lang="en">
      <head><meta charset="UTF-8" /></head>
      <body style="margin:0;padding:0;background:#f7f7fb;font-family:Arial,Helvetica,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7fb;padding:40px 0;">
          <tr>
            <td align="center">
              <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px -4px rgba(20,20,40,0.08);">
                <!-- Header band -->
                <tr>
                  <td style="background:linear-gradient(135deg,#0ea5e9,#06b6d4);padding:28px 32px;">
                    <span style="color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;">CELORAX</span>
                  </td>
                </tr>
                <!-- Body -->
                <tr>
                  <td style="padding:32px;">
                    <h2 style="margin:0 0 8px;font-size:20px;color:#14141f;">Verify your email</h2>
                    <p style="margin:0 0 24px;font-size:14px;color:#6b6b80;line-height:1.6;">
                      Hi ${name},<br /><br />
                      Thanks for signing up! Confirm your email using either option below. This code and link expire in 15&nbsp;minutes.
                    </p>

                    <!-- 6-digit code -->
                    <div style="margin:0 0 24px;padding:20px;border-radius:12px;background:#f0f9ff;text-align:center;">
                      <p style="margin:0 0 8px;font-size:12px;color:#0284c7;font-weight:600;text-transform:uppercase;letter-spacing:1px;">Your verification code</p>
                      <p style="margin:0;font-size:32px;font-weight:700;letter-spacing:8px;color:#0c4a6e;font-family:'Courier New',monospace;">${code}</p>
                    </div>

                    <a href="${verifyUrl}"
                       style="display:inline-block;padding:14px 36px;background:#0ea5e9;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;border-radius:10px;">
                      Verify with link
                    </a>
                    <p style="margin:24px 0 0;font-size:12px;color:#8f8fa3;line-height:1.5;">
                      Or paste this URL into your browser:<br />
                      <a href="${verifyUrl}" style="color:#0ea5e9;word-break:break-all;">${verifyUrl}</a>
                    </p>
                  </td>
                </tr>
                <!-- Footer -->
                <tr>
                  <td style="padding:16px 32px;border-top:1px solid #e4e4ec;">
                    <p style="margin:0;font-size:11px;color:#8f8fa3;text-align:center;">
                      If you did not create an account, you can safely ignore this email.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `,
  });
}

export async function sendPasswordResetEmail(
  to: string,
  token: string,
): Promise<void> {
  const { appUrl } = smtpConfig();
  const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;

  await getTransporter().sendMail({
    from: fromHeader(),
    to,
    subject: "Reset your password — CELORAX",
    html: `
      <!DOCTYPE html>
      <html lang="en">
      <head><meta charset="UTF-8" /></head>
      <body style="margin:0;padding:0;background:#f7f7fb;font-family:Arial,Helvetica,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7fb;padding:40px 0;">
          <tr>
            <td align="center">
              <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px -4px rgba(20,20,40,0.08);">
                <!-- Header band -->
                <tr>
                  <td style="background:linear-gradient(135deg,#0ea5e9,#06b6d4);padding:28px 32px;">
                    <span style="color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;">CELORAX</span>
                  </td>
                </tr>
                <!-- Body -->
                <tr>
                  <td style="padding:32px;">
                    <h2 style="margin:0 0 8px;font-size:20px;color:#14141f;">Reset your password</h2>
                    <p style="margin:0 0 24px;font-size:14px;color:#6b6b80;line-height:1.6;">
                      We received a request to reset the password for this email address. Click the button below to choose a new password. This link expires in 15&nbsp;minutes.
                    </p>
                    <a href="${resetUrl}"
                       style="display:inline-block;padding:14px 36px;background:#0ea5e9;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;border-radius:10px;">
                      Reset password
                    </a>
                    <p style="margin:24px 0 0;font-size:12px;color:#8f8fa3;line-height:1.5;">
                      If the button doesn't work, copy and paste this URL into your browser:<br />
                      <a href="${resetUrl}" style="color:#0ea5e9;word-break:break-all;">${resetUrl}</a>
                    </p>
                  </td>
                </tr>
                <!-- Footer -->
                <tr>
                  <td style="padding:16px 32px;border-top:1px solid #e4e4ec;">
                    <p style="margin:0;font-size:11px;color:#8f8fa3;text-align:center;">
                      If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `,
  });
}
