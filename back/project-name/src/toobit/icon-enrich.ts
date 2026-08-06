import axios from 'axios';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

const http = axios.create({
  timeout: 12_000,
  proxy: false,
  validateStatus: () => true,
  maxRedirects: 3,
});

const MAX_ICON_BYTES = 2_000_000;

/** Tickers SpotHQ CDN misses / CoinGecko id ≠ symbol */
export const KNOWN_COINGECKO: Record<
  string,
  { id: string; name: string; iconUrl: string }
> = {
  '0G': {
    id: 'zero-gravity',
    name: '0G',
    iconUrl:
      'https://coin-images.coingecko.com/coins/images/69096/large/0G_1024x1024_Circular_Outlined.png',
  },
};

export function knownCoinGecko(symbol: string) {
  const sym = String(symbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return KNOWN_COINGECKO[sym] ?? null;
}

/** Quick check that a remote icon URL responds OK. */
export async function probeIconUrl(url: string): Promise<boolean> {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return false;
  try {
    const head = await http.head(u);
    if (head.status >= 200 && head.status < 400) return true;
    const get = await http.get(u, {
      responseType: 'arraybuffer',
      headers: { Range: 'bytes=0-64' },
    });
    return get.status >= 200 && get.status < 400;
  } catch {
    return false;
  }
}

/**
 * Resolve a CoinGecko image for a ticker symbol (best-effort).
 */
export async function fetchCoinGeckoIcon(symbol: string): Promise<{
  iconUrl: string;
  name: string;
  coingeckoId: string;
} | null> {
  const sym = String(symbol || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!sym) return null;

  const known = knownCoinGecko(sym);
  if (known) {
    return {
      iconUrl: known.iconUrl,
      name: known.name,
      coingeckoId: known.id,
    };
  }

  try {
    const res = await http.get(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(sym)}`,
      { headers: { Accept: 'application/json' } },
    );
    if (res.status >= 400) return null;
    const coins = (res.data?.coins ?? []) as Array<{
      id: string;
      name: string;
      symbol: string;
      large?: string;
      thumb?: string;
    }>;
    const hit =
      coins.find((c) => c.symbol?.toUpperCase() === sym) ??
      coins.find((c) => c.id?.toUpperCase() === sym) ??
      coins[0];
    if (!hit) return null;
    const iconUrl = hit.large || hit.thumb;
    if (!iconUrl) return null;
    return {
      iconUrl,
      name: hit.name,
      coingeckoId: hit.id,
    };
  } catch {
    return null;
  }
}

/** TradFi / metals fallbacks for common underlyings. */
export function tradfiIconFallback(
  underlying: string,
  assetClass: string,
): string | null {
  const u = String(underlying || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const ac = (assetClass || '').toLowerCase();

  const metals: Record<string, string> = {
    XAU: 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/gold.png',
    XAG: 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/silver.png',
    XPT: 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/gold.png',
    XPD: 'https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/gold.png',
    PAXG: 'https://assets.coingecko.com/coins/images/9519/large/paxgold.png',
    XAUT: 'https://assets.coingecko.com/coins/images/10481/large/Tether_Gold.png',
  };
  if (metals[u]) return metals[u];

  if (ac === 'forex' || (u.length === 6 && /^[A-Z]{6}$/.test(u))) {
    const base = u.slice(0, 3).toLowerCase();
    // flagcdn ISO codes for common FX bases
    const fxFlag: Record<string, string> = {
      eur: 'eu',
      gbp: 'gb',
      jpy: 'jp',
      aud: 'au',
      cad: 'ca',
      chf: 'ch',
      nzd: 'nz',
      usd: 'us',
      cny: 'cn',
      cnh: 'cn',
      hkd: 'hk',
      sgd: 'sg',
      try: 'tr',
      zar: 'za',
      mxn: 'mx',
      sek: 'se',
      nok: 'no',
      dkk: 'dk',
      pln: 'pl',
      inr: 'in',
      krw: 'kr',
      brl: 'br',
    };
    const code = fxFlag[base];
    if (code) return `https://flagcdn.com/w80/${code}.png`;
  }

  if (ac === 'forex' && u.length <= 3) {
    const map: Record<string, string> = {
      EUR: 'eu',
      GBP: 'gb',
      JPY: 'jp',
      AUD: 'au',
      CAD: 'ca',
      CHF: 'ch',
      NZD: 'nz',
      USD: 'us',
    };
    const code = map[u];
    if (code) return `https://flagcdn.com/w80/${code}.png`;
  }

  return null;
}

function guessIconExt(url: string, contentType: string): string {
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('svg')) return '.svg';
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('png')) return '.png';
  const fromUrl = url.match(/\.(png|jpe?g|webp|svg)(\?|#|$)/i);
  if (fromUrl) {
    const e = fromUrl[1].toLowerCase();
    return e === 'jpeg' ? '.jpg' : `.${e}`;
  }
  return '.png';
}

function safeIconBase(name: string): string {
  return (
    String(name || 'icon')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .toLowerCase()
      .slice(0, 80) || 'icon'
  );
}

/**
 * Download a remote logo onto disk under /uploads/... so the UI never
 * depends on flaky third-party CDNs (SpotHQ 404s, CoinGecko rate limits).
 * Already-local `/uploads/...` paths are returned as-is.
 */
export async function downloadIconToUploads(
  remoteUrl: string,
  safeBaseName: string,
  subdir = 'futures-icons',
): Promise<string | null> {
  const u = String(remoteUrl || '').trim();
  if (!u) return null;
  if (u.startsWith('/uploads/')) return u;
  if (!/^https?:\/\//i.test(u)) return null;

  try {
    const res = await http.get(u, {
      responseType: 'arraybuffer',
      headers: {
        Accept: 'image/*,*/*',
        'User-Agent': 'CELORAX-icon-mirror/1.0',
      },
    });
    if (res.status < 200 || res.status >= 400) return null;
    const buf = Buffer.from(res.data as ArrayBuffer);
    if (buf.length < 24 || buf.length > MAX_ICON_BYTES) return null;

    const ext = guessIconExt(u, String(res.headers['content-type'] || ''));
    const dir = join(process.cwd(), 'uploads', subdir);
    await mkdir(dir, { recursive: true });
    const filename = `${safeIconBase(safeBaseName)}-${Date.now()}${ext}`;
    await writeFile(join(dir, filename), buf);
    return `/uploads/${subdir}/${filename}`;
  } catch {
    return null;
  }
}

/** Deterministic pastel-ish fill from a label (no external deps). */
function monogramFill(label: string): string {
  let h = 0;
  for (let i = 0; i < label.length; i++) {
    h = (h * 31 + label.charCodeAt(i)) >>> 0;
  }
  const hue = h % 360;
  return `hsl(${hue} 42% 42%)`;
}

/**
 * Last-resort local SVG mark (initials). Prefer real downloaded logos;
 * AI brand SVGs are unreliable and often wrong/copyrighted.
 */
export async function writeMonogramSvg(
  labelRaw: string,
  safeBaseName: string,
  subdir = 'futures-icons',
): Promise<string> {
  const label = String(labelRaw || '?').trim() || '?';
  const letters =
    label.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  const fill = monogramFill(label.toUpperCase());
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <circle cx="64" cy="64" r="64" fill="${fill}"/>
  <text x="64" y="64" text-anchor="middle" dominant-baseline="central"
    font-family="system-ui,Segoe UI,sans-serif" font-size="${letters.length > 1 ? 42 : 52}"
    font-weight="700" fill="#fff">${letters}</text>
</svg>
`;
  const dir = join(process.cwd(), 'uploads', subdir);
  await mkdir(dir, { recursive: true });
  const filename = `${safeIconBase(safeBaseName)}-mono-${Date.now()}.svg`;
  await writeFile(join(dir, filename), svg, 'utf8');
  return `/uploads/${subdir}/${filename}`;
}
