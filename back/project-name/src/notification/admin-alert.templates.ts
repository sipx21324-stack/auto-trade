const APP_URL = () =>
  process.env.PUBLIC_APP_URL ??
  process.env.TELEGRAM_WEBAPP_URL?.replace(/\/m\/?$/, '') ??
  'https://celorax.com';

const ADMIN_URL = () =>
  process.env.ADMIN_PANEL_URL ?? `${APP_URL()}/adminpanel`;

function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shell(opts: {
  title: string;
  accent: string;
  badge: string;
  rows: Array<{ label: string; value: string }>;
  ctaHref: string;
  ctaLabel: string;
}): string {
  const rowsHtml = opts.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #1f2430;color:#8b93a7;font-size:13px;">${esc(r.label)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #1f2430;text-align:right;font-size:14px;font-weight:600;color:#f4f6fb;">${esc(r.value)}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#09090b;font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#09090b;padding:28px 12px;">
    <tr><td align="center">
      <table width="100%" style="max-width:560px;background:#121214;border:1px solid #23232a;border-radius:14px;overflow:hidden;">
        <tr>
          <td style="padding:22px 24px 12px;">
            <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${opts.accent}22;color:${opts.accent};font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">${esc(opts.badge)}</div>
            <h1 style="margin:14px 0 0;font-size:20px;line-height:1.3;color:#fafafa;">${esc(opts.title)}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:4px 24px 8px;">
            <table width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 24px 26px;" align="center">
            <a href="${esc(opts.ctaHref)}" style="display:inline-block;background:#04ac79;color:#09090b;text-decoration:none;font-weight:700;font-size:13px;padding:12px 20px;border-radius:10px;">${esc(opts.ctaLabel)}</a>
          </td>
        </tr>
      </table>
      <p style="margin:16px 0 0;color:#52525b;font-size:11px;">CELORAX admin alert</p>
    </td></tr>
  </table>
</body>
</html>`;
}

export function fundingRequestAdminEmail(data: {
  userName: string;
  userEmail: string;
  userId: number;
  planId: string;
  capital: string;
  entryFee: string;
  challengeId: number;
}): { subject: string; html: string } {
  return {
    subject: `[CELORAX] New funding request · ${data.planId} · #${data.challengeId}`,
    html: shell({
      title: 'New funding challenge request',
      accent: '#f59e0b',
      badge: 'Funding',
      rows: [
        { label: 'User', value: `${data.userName} <${data.userEmail}>` },
        { label: 'User ID', value: String(data.userId) },
        { label: 'Plan', value: data.planId },
        { label: 'Capital', value: `${data.capital} USDT` },
        { label: 'Entry fee', value: `${data.entryFee} USDT` },
        { label: 'Challenge ID', value: `#${data.challengeId}` },
        { label: 'Status', value: 'Pending approval' },
      ],
      ctaHref: `${ADMIN_URL()}/funding`,
      ctaLabel: 'Open funding admin',
    }),
  };
}

export function tomanChargeAdminEmail(data: {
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
}): { subject: string; html: string } {
  const paid = data.kind === 'paid';
  return {
    subject: paid
      ? `[CELORAX] Toman charge paid · ${data.amountToman.toLocaleString('en-US')} T · #${data.paymentId}`
      : `[CELORAX] Toman charge started · ${data.amountToman.toLocaleString('en-US')} T · #${data.paymentId}`,
    html: shell({
      title: paid ? 'Toman wallet charge paid' : 'Toman wallet charge started',
      accent: paid ? '#04ac79' : '#38bdf8',
      badge: 'Toman charge',
      rows: [
        { label: 'User', value: `${data.userName} <${data.userEmail}>` },
        { label: 'User ID', value: String(data.userId) },
        { label: 'Payment ID', value: `#${data.paymentId}` },
        { label: 'Account ID', value: `#${data.accountId}` },
        {
          label: 'Amount',
          value: `${data.amountToman.toLocaleString('en-US')} Toman`,
        },
        {
          label: 'Credit',
          value: `${data.creditAmount} ${data.creditAsset} (~${data.creditUsdt} USDT)`,
        },
        { label: 'Status', value: paid ? 'PAID' : 'PENDING' },
        ...(data.refId
          ? [{ label: 'Ref ID', value: String(data.refId) }]
          : []),
      ],
      ctaHref: `${ADMIN_URL()}/wallet-charges`,
      ctaLabel: 'Open wallet charges',
    }),
  };
}

export function supportMessageAdminEmail(data: {
  kind: 'ticket' | 'reply';
  userName: string;
  userEmail: string;
  userId: number;
  ticketId: number;
  subject: string;
  body: string;
}): { subject: string; html: string } {
  const isNew = data.kind === 'ticket';
  const preview =
    data.body.length > 280 ? `${data.body.slice(0, 280)}…` : data.body;
  return {
    subject: isNew
      ? `[CELORAX] New support ticket · #${data.ticketId}`
      : `[CELORAX] Support reply · #${data.ticketId}`,
    html: shell({
      title: isNew ? 'New support ticket' : 'New user message on support',
      accent: '#a78bfa',
      badge: 'Support',
      rows: [
        { label: 'User', value: `${data.userName} <${data.userEmail}>` },
        { label: 'User ID', value: String(data.userId) },
        { label: 'Ticket ID', value: `#${data.ticketId}` },
        { label: 'Subject', value: data.subject },
        { label: 'Message', value: preview },
      ],
      ctaHref: `${ADMIN_URL()}/support`,
      ctaLabel: 'Open support inbox',
    }),
  };
}
