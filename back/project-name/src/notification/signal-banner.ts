import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import * as fs from 'fs';
import * as path from 'path';

export type SignalBannerPayload = {
  kind: 'entry' | 'exit';
  symbol: string;
  signalType: string;
  resolution: string;
  signalId: number;
  entryPrice: number;
  stopLoss?: number | null;
  exitPrice?: number | null;
  exitReason?: string | null;
  pnlPercentage?: number | null;
  pnlR?: number | null;
};

const SIZE = 1080;
const BG = '#0b0d12';
const PANEL = '#12151c';
const MUTED = '#8b93a7';
const TEXT = '#f4f6fb';
const GREEN = '#3dd68c';
const RED = '#f07178';
const BLUE = '#5b8cff';
const LINE = '#222836';

const FONT_BY_WEIGHT: Record<number, string> = {
  500: 'InterBannerMedium',
  600: 'InterBannerSemiBold',
  700: 'InterBannerBold',
  800: 'InterBannerExtraBold',
};
let fontsReady = false;

function resolveFontsDir(): string | null {
  const candidates = [
    path.join(__dirname, '..', '..', 'assets', 'fonts'), // src/ or dist/
    path.join(process.cwd(), 'assets', 'fonts'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'Inter-Bold.ttf'))) return dir;
  }
  return null;
}

function ensureFonts() {
  if (fontsReady) return;
  const dir = resolveFontsDir();
  if (!dir) return;
  const files: Array<[string, string]> = [
    ['Inter-Medium.ttf', FONT_BY_WEIGHT[500]],
    ['Inter-SemiBold.ttf', FONT_BY_WEIGHT[600]],
    ['Inter-Bold.ttf', FONT_BY_WEIGHT[700]],
    ['Inter-ExtraBold.ttf', FONT_BY_WEIGHT[800]],
  ];
  for (const [file, family] of files) {
    const full = path.join(dir, file);
    if (fs.existsSync(full)) {
      GlobalFonts.registerFromPath(full, family);
    }
  }
  fontsReady = true;
}

function font(weight: number, size: number): string {
  const family = FONT_BY_WEIGHT[weight] ?? FONT_BY_WEIGHT[700];
  return `${size}px "${family}", sans-serif`;
}

function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return `$${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function fmtPct(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function fmtR(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`;
}

function formatPair(symbol: string): string {
  const raw = (symbol || 'btc_usdt').replace(/[-/]/g, '_').toUpperCase();
  const parts = raw.split('_').filter(Boolean);
  if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
  if (raw.endsWith('USDT')) return `${raw.slice(0, -4)}/USDT`;
  return raw;
}

type Ctx = ReturnType<ReturnType<typeof createCanvas>['getContext']>;

function roundRect(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawRow(
  ctx: Ctx,
  y: number,
  label: string,
  value: string,
  valueColor = TEXT,
) {
  ctx.fillStyle = MUTED;
  ctx.font = font(500, 28);
  ctx.textAlign = 'left';
  ctx.fillText(label, 100, y);
  ctx.fillStyle = valueColor;
  ctx.font = font(700, 32);
  ctx.textAlign = 'right';
  ctx.fillText(value, SIZE - 100, y);
  ctx.textAlign = 'left';

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(100, y + 28);
  ctx.lineTo(SIZE - 100, y + 28);
  ctx.stroke();
}

/**
 * Exchange-style 1:1 signal ticket (PNG) for Telegram share cards.
 */
export async function renderSignalBanner(
  payload: SignalBannerPayload,
): Promise<Buffer> {
  ensureFonts();
  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d');

  const isBuy = String(payload.signalType).toUpperCase() === 'BUY';
  const sideColor = isBuy ? GREEN : RED;
  const pair = formatPair(payload.symbol);
  const side = String(payload.signalType).toUpperCase();
  const tf = `${payload.resolution}m`;

  const pnl =
    payload.pnlPercentage != null ? Number(payload.pnlPercentage) : null;
  const win = payload.kind === 'exit' ? (pnl == null ? null : pnl >= 0) : null;
  const accent =
    payload.kind === 'entry'
      ? BLUE
      : win === false
        ? RED
        : win === true
          ? GREEN
          : BLUE;

  // Background
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Soft radial glow
  const glow = ctx.createRadialGradient(
    SIZE * 0.3,
    SIZE * 0.2,
    40,
    SIZE * 0.3,
    SIZE * 0.2,
    520,
  );
  glow.addColorStop(0, `${accent}33`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Outer card
  roundRect(ctx, 48, 48, SIZE - 96, SIZE - 96, 36);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(48, 48, SIZE - 96, 10);

  // Brand
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = font(800, 26);
  ctx.fillText('C E L O R A X', 100, 140);

  // Badge
  const badge =
    payload.kind === 'entry'
      ? 'SIGNAL ENTRY'
      : win === true
        ? 'WIN · EXIT'
        : win === false
          ? 'LOSS · EXIT'
          : 'SIGNAL EXIT';

  ctx.font = font(800, 22);
  const badgeW = ctx.measureText(badge).width + 36;
  roundRect(ctx, 100, 168, badgeW, 44, 22);
  ctx.fillStyle = `${accent}33`;
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillText(badge, 118, 198);

  // Pair + side
  ctx.fillStyle = TEXT;
  ctx.font = font(800, 72);
  ctx.fillText(pair, 100, 300);

  roundRect(ctx, 100, 330, 160, 52, 14);
  ctx.fillStyle = `${sideColor}22`;
  ctx.fill();
  ctx.strokeStyle = `${sideColor}66`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = sideColor;
  ctx.font = font(800, 28);
  ctx.fillText(side, 100 + (160 - ctx.measureText(side).width) / 2, 365);

  ctx.fillStyle = MUTED;
  ctx.font = font(600, 28);
  ctx.fillText(tf, 280, 365);

  // Big PnL for exit
  let rowY = 460;
  if (payload.kind === 'exit') {
    const pnlColor = win === false ? RED : GREEN;
    ctx.fillStyle = pnlColor;
    ctx.font = font(800, 96);
    ctx.fillText(fmtPct(pnl), 100, 470);
    ctx.fillStyle = MUTED;
    ctx.font = font(600, 30);
    ctx.fillText(`Risk units  ${fmtR(payload.pnlR)}`, 100, 520);
    rowY = 600;
  }

  const rows: Array<{ label: string; value: string; color?: string }> = [];
  if (payload.kind === 'entry') {
    rows.push(
      { label: 'Entry', value: fmtPrice(payload.entryPrice) },
      {
        label: 'Stop Loss',
        value: fmtPrice(payload.stopLoss),
        color: RED,
      },
      { label: 'Timeframe', value: tf },
      { label: 'Signal #', value: String(payload.signalId) },
    );
  } else {
    rows.push(
      { label: 'Entry', value: fmtPrice(payload.entryPrice) },
      { label: 'Exit', value: fmtPrice(payload.exitPrice) },
      {
        label: 'Reason',
        value: String(payload.exitReason ?? '—').toUpperCase(),
      },
      { label: 'Signal #', value: String(payload.signalId) },
    );
  }

  for (const row of rows) {
    drawRow(ctx, rowY, row.label, row.value, row.color ?? TEXT);
    rowY += 78;
  }

  // Footer
  ctx.fillStyle = MUTED;
  ctx.font = font(600, 24);
  ctx.fillText('celorax.com', 100, SIZE - 100);
  ctx.textAlign = 'right';
  ctx.fillText(
    payload.kind === 'entry' ? 'Shareable signal ticket' : 'Trade result ticket',
    SIZE - 100,
    SIZE - 100,
  );
  ctx.textAlign = 'left';

  return Buffer.from(canvas.toBuffer('image/png'));
}
