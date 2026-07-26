const APP_URL = () =>
  process.env.PUBLIC_APP_URL ??
  process.env.TELEGRAM_WEBAPP_URL?.replace(/\/m\/?$/, '') ??
  'https://celorax.com';

function fmtUsd(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const sign = n > 0 ? '+' : '';
  return `${sign}$${Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function shell(opts: {
  title: string;
  accent: string;
  badge: string;
  rows: Array<{ label: string; value: string; valueColor?: string }>;
  ctaHref: string;
  ctaLabel: string;
}): string {
  const rowsHtml = opts.rows
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #1f2430;color:#8b93a7;font-size:13px;">${r.label}</td>
        <td style="padding:10px 0;border-bottom:1px solid #1f2430;text-align:right;font-size:14px;font-weight:600;color:${r.valueColor ?? '#f4f6fb'};">${r.value}</td>
      </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#0b0d12;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0b0d12;padding:32px 12px;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#12151c;border-radius:18px;overflow:hidden;border:1px solid #222836;">
        <tr>
          <td style="background:linear-gradient(135deg,${opts.accent} 0%,#12151c 100%);padding:28px 28px 20px;">
            <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:rgba(255,255,255,.75);font-weight:700;">CELORAX</div>
            <div style="margin-top:10px;display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(0,0,0,.35);color:#fff;font-size:11px;font-weight:700;">${opts.badge}</div>
            <h1 style="margin:12px 0 0;color:#fff;font-size:24px;line-height:1.25;">${opts.title}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 28px 8px;">
            <table width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 28px 28px;" align="center">
            <a href="${opts.ctaHref}" style="display:inline-block;background:${opts.accent};color:#0b0d12;text-decoration:none;font-weight:800;font-size:13px;padding:12px 22px;border-radius:10px;">${opts.ctaLabel}</a>
            <p style="margin:16px 0 0;color:#5c657a;font-size:11px;">Automated trade alert — manage prefs in your profile.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export type BetMailPayload = {
  betId: number;
  signalType: string;
  resolution: string;
  entryPrice: number;
  exitPrice?: number | null;
  amount?: number | null;
  realizedPnlUsd?: number | null;
  pnlPercentage?: number | null;
  status?: string | null;
};

export function betOpenedEmail(p: BetMailPayload) {
  const html = shell({
    title: `${p.signalType} position opened`,
    accent: '#3dd68c',
    badge: 'TRADE OPEN',
    rows: [
      { label: 'Pair', value: 'BTC / USDT' },
      { label: 'Direction', value: p.signalType, valueColor: p.signalType === 'BUY' ? '#3dd68c' : '#f07178' },
      { label: 'Timeframe', value: `${p.resolution}m` },
      { label: 'Entry', value: fmtPrice(p.entryPrice) },
      { label: 'Size', value: p.amount != null ? `$${Number(p.amount).toFixed(2)}` : '—' },
      { label: 'Bet #', value: String(p.betId) },
    ],
    ctaHref: `${APP_URL()}/m/positions`,
    ctaLabel: 'Open Mini App',
  });
  return {
    subject: `CELORAX · ${p.signalType} opened @ ${fmtPrice(p.entryPrice)}`,
    html,
  };
}

export function betClosedEmail(p: BetMailPayload) {
  const pnl = Number(p.realizedPnlUsd ?? 0);
  const win = pnl >= 0;
  const html = shell({
    title: win ? 'Position closed in profit' : 'Position closed',
    accent: win ? '#3dd68c' : '#f07178',
    badge: p.status === 'WON' ? 'WIN' : p.status === 'LOST' ? 'LOSS' : 'CLOSED',
    rows: [
      { label: 'Pair', value: 'BTC / USDT' },
      { label: 'Direction', value: p.signalType },
      { label: 'Timeframe', value: `${p.resolution}m` },
      { label: 'Entry → Exit', value: `${fmtPrice(p.entryPrice)} → ${fmtPrice(p.exitPrice)}` },
      {
        label: 'PnL',
        value: `${fmtUsd(pnl)}${p.pnlPercentage != null ? ` (${p.pnlPercentage >= 0 ? '+' : ''}${p.pnlPercentage.toFixed(2)}%)` : ''}`,
        valueColor: win ? '#3dd68c' : '#f07178',
      },
      { label: 'Bet #', value: String(p.betId) },
    ],
    ctaHref: `${APP_URL()}/m/positions`,
    ctaLabel: 'View results',
  });
  return {
    subject: `CELORAX · ${win ? 'Profit' : 'Closed'} ${fmtUsd(pnl)}`,
    html,
  };
}

export function signalConfirmedEmail(p: {
  signalId: number;
  signalType: string;
  resolution: string;
  entryPrice: number;
}) {
  const html = shell({
    title: `New ${p.signalType} signal confirmed`,
    accent: '#5b8cff',
    badge: 'SIGNAL',
    rows: [
      { label: 'Pair', value: 'BTC / USDT' },
      { label: 'Direction', value: p.signalType, valueColor: p.signalType === 'BUY' ? '#3dd68c' : '#f07178' },
      { label: 'Timeframe', value: `${p.resolution}m` },
      { label: 'Entry', value: fmtPrice(p.entryPrice) },
      { label: 'Signal #', value: String(p.signalId) },
    ],
    ctaHref: `${APP_URL()}/m/asset/btc`,
    ctaLabel: 'Open chart',
  });
  return {
    subject: `CELORAX · ${p.signalType} signal ${p.resolution}m`,
    html,
  };
}
