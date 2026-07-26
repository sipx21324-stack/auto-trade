/**
 * LIVE LBank smoke test (real money).
 *
 * Flow:
 *  1) Spot + futures USDT balances
 *  2) Spot → futures transfer if futures margin is short
 *  3) Set lowest usable leverage on BTCUSDT
 *  4) Market-open minimum size long
 *  5) Market-close the position
 *
 * Run from back/project-name:
 *   npm run test:lbank:live
 *
 * Requires .env: LBANK_API_KEY, LBANK_SECRET_KEY (HmacSHA256).
 * API key needs: Read + Trade + Futures + Transfer.
 */
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import axios, { type AxiosInstance } from 'axios';

const SPOT_BASE = 'https://api.lbkex.com';
/** Official docs host first; mirrors tried if openresty 403s private paths. */
const FUT_BASES = [
  'https://lbkperp.lbank.com', // official contract REST (docs)
];
const PRODUCT_GROUP = 'SwapU';
const SYMBOL = 'BTCUSDT';
const SIGNATURE_METHOD = 'HmacSHA256';
/** Buffer above minOrderCost for fees / margin. */
const TRANSFER_BUFFER_USDT = 2;

const http: AxiosInstance = axios.create({
  timeout: 20_000,
  proxy: false,
  validateStatus: () => true,
  headers: {
    'User-Agent': 'lbank-live-smoke/1.0 (+auto-trade)',
    Accept: 'application/json',
  },
});

let futBase = FUT_BASES[0];

type Json = Record<string, unknown>;

function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === '') {
      process.env[key] = val;
    }
  }
}

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function echostr(): string {
  // 32 hex chars — within LBank's 30–40 alnum requirement
  return crypto.randomBytes(16).toString('hex');
}

function md5Upper(s: string): string {
  return crypto.createHash('md5').update(s, 'utf8').digest('hex').toUpperCase();
}

function hmacSha256Hex(message: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest('hex');
}

/** Sort params and build `k=v&…` (values as-is, matching LBank docs / CCXT). */
function sortedQuery(params: Record<string, string | number>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
}

function signParams(
  params: Record<string, string | number>,
  apiKey: string,
  secret: string,
  timestamp: string,
  echo: string,
): string {
  const toSign: Record<string, string | number> = {
    ...params,
    api_key: apiKey,
    echostr: echo,
    signature_method: SIGNATURE_METHOD,
    timestamp,
  };
  const prepared = md5Upper(sortedQuery(toSign));
  return hmacSha256Hex(prepared, secret);
}

function isOk(body: any): boolean {
  if (!body || typeof body !== 'object') return false;
  if (body.error_code === 0 || body.error_code === '0') return true;
  if (body.result === true || body.result === 'true' || body.result === 'success') {
    return body.error_code == null || body.error_code === 0 || body.error_code === '0';
  }
  if (body.success === true) return true;
  return false;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function spotPost(
  pathName: string,
  params: Record<string, string | number>,
  apiKey: string,
  secret: string,
): Promise<{ status: number; body: any }> {
  const timestamp = String(Date.now());
  const echo = echostr();
  const sign = signParams(params, apiKey, secret, timestamp, echo);
  const bodyParams: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(params).map(([k, v]) => [k, String(v)]),
    ),
    api_key: apiKey,
    sign,
  };
  const form = new URLSearchParams(bodyParams).toString();
  const res = await http.post(`${SPOT_BASE}${pathName}`, form, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      timestamp,
      signature_method: SIGNATURE_METHOD,
      echostr: echo,
    },
  });
  return { status: res.status, body: res.data };
}

function isHtmlForbidden(status: number, body: unknown): boolean {
  if (status === 403 || status === 404) return true;
  return typeof body === 'string' && /<\s*html/i.test(body);
}

async function futPost(
  pathName: string,
  params: Record<string, string | number>,
  apiKey: string,
  secret: string,
  base = futBase,
  opts: { authInBody?: boolean } = {},
): Promise<{ status: number; body: any }> {
  const timestamp = String(Date.now());
  const echo = echostr();
  const sign = signParams(params, apiKey, secret, timestamp, echo);
  // Docs: JSON body; auth trio in headers. Optional: also put auth fields in body.
  const body: Json = {
    ...params,
    api_key: apiKey,
    sign,
  };
  if (opts.authInBody) {
    body.echostr = echo;
    body.signature_method = SIGNATURE_METHOD;
    body.timestamp = timestamp;
  }
  try {
    const res = await http.post(`${base}${pathName}`, body, {
      headers: {
        'Content-Type': 'application/json',
        timestamp,
        signature_method: SIGNATURE_METHOD,
        echostr: echo,
        api_key: apiKey,
      },
    });
    return { status: res.status, body: res.data };
  } catch (err: any) {
    return {
      status: 0,
      body: { error: err?.code ?? err?.message ?? String(err) },
    };
  }
}

/** Some gateways accept form-urlencoded on private futures paths. */
async function futPostForm(
  pathName: string,
  params: Record<string, string | number>,
  apiKey: string,
  secret: string,
  base = futBase,
): Promise<{ status: number; body: any }> {
  const timestamp = String(Date.now());
  const echo = echostr();
  const sign = signParams(params, apiKey, secret, timestamp, echo);
  const bodyParams: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(params).map(([k, v]) => [k, String(v)]),
    ),
    api_key: apiKey,
    sign,
  };
  const form = new URLSearchParams(bodyParams).toString();
  const res = await http.post(`${base}${pathName}`, form, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      timestamp,
      signature_method: SIGNATURE_METHOD,
      echostr: echo,
    },
  });
  return { status: res.status, body: res.data };
}

async function pickFuturesBase(
  apiKey: string,
  secret: string,
): Promise<{ path: string; status: number; body: any }> {
  const accountPaths = [
    '/cfd/openApi/v1/prv/account',
    '/cfd/openApi/v1/prv/getAccount',
    '/cfd/openApi/v1/prv/assetPage',
  ];
  const params = { asset: 'USDT', productGroup: PRODUCT_GROUP };

  for (const base of FUT_BASES) {
    try {
      const pub = await http.get(`${base}/cfd/openApi/v1/pub/getTime`);
      const pubHtml = isHtmlForbidden(pub.status, pub.data);
      logStep(`Futures pub getTime @ ${base}`, {
        status: pub.status,
        body: pubHtml
          ? String(pub.data).replace(/\s+/g, ' ').slice(0, 80)
          : pub.data,
      });
    } catch (err: any) {
      console.log(`[futures] skip base ${base}: ${err?.code ?? err?.message}`);
      continue;
    }

    for (const p of accountPaths) {
      const attempts: Array<() => Promise<{ status: number; body: any }>> = [
        () => futPost(p, params, apiKey, secret, base, { authInBody: false }),
        () => futPost(p, params, apiKey, secret, base, { authInBody: true }),
        () => futPostForm(p, params, apiKey, secret, base),
      ];
      for (let i = 0; i < attempts.length; i++) {
        const r = await attempts[i]();
        const html = isHtmlForbidden(r.status, r.body);
        logStep(
          `Futures account #${i} ${base}${p} (HTTP ${r.status})`,
          html && typeof r.body === 'string'
            ? r.body.replace(/\s+/g, ' ').slice(0, 120)
            : r.body,
        );
        if (html || r.status === 0) continue;
        if (
          r.status === 200 ||
          r.body?.error_code != null ||
          r.body?.msg != null ||
          r.body?.code != null
        ) {
          futBase = base;
          console.log(`[futures] using base=${base} path=${p}`);
          return { path: p, ...r };
        }
      }
    }
  }
  throw new Error(
    [
      'Futures private API unreachable: lbkperp.lbank.com returns openresty HTTP 403 for all /cfd/openApi/v1/prv/* (and unknown) paths.',
      'Public futures (/pub/*) works; spot private works and API key has enableFuturesTrading=true.',
      'Likely causes: datacenter IP blocked for futures private gateway, or futures REST private routes not enabled for this account/region.',
      'Next: confirm futures balance in LBank UI, add this server egress IP to API whitelist, ask LBank support for futures private REST access from that IP.',
    ].join(' '),
  );
}

function logStep(title: string, data: unknown) {
  console.log(`\n=== ${title} ===`);
  console.log(
    typeof data === 'string' ? data : JSON.stringify(data, null, 2),
  );
}

function parseUsdt(n: unknown): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : 0;
}

function extractSpotUsdt(body: any): number {
  const data = body?.data;
  const fromRow = (row: any) =>
    parseUsdt(
      row?.usableAmt ?? row?.free ?? row?.assetAmt ?? row?.balance ?? row?.available,
    );

  if (Array.isArray(data)) {
    const row = data.find(
      (r: any) => String(r?.coin ?? r?.asset ?? '').toLowerCase() === 'usdt',
    );
    if (row) return fromRow(row);
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if (Array.isArray(data.balances)) {
      const row = data.balances.find(
        (r: any) => String(r?.asset ?? r?.coin ?? '').toLowerCase() === 'usdt',
      );
      if (row) return fromRow(row);
    }
    const usdt = data.usdt ?? data.USDT;
    if (typeof usdt === 'string' || typeof usdt === 'number') {
      return parseUsdt(usdt);
    }
    if (usdt && typeof usdt === 'object') {
      return parseUsdt(usdt.usableAmt ?? usdt.free ?? usdt.available);
    }
  }
  return 0;
}

function extractFutUsdt(body: any): number {
  const data = body?.data;
  if (data == null) return 0;
  if (typeof data === 'number' || typeof data === 'string') {
    return parseUsdt(data);
  }
  if (Array.isArray(data)) {
    const row =
      data.find(
        (r: any) =>
          String(r?.asset ?? r?.coin ?? r?.currency ?? '').toUpperCase() ===
          'USDT',
      ) ?? data[0];
    return parseUsdt(
      row?.availableBalance ??
        row?.available ??
        row?.availableMargin ??
        row?.balance ??
        row?.equity ??
        row?.canUseAmount ??
        row?.usableAmt,
    );
  }
  return parseUsdt(
    data.availableBalance ??
      data.available ??
      data.availableMargin ??
      data.balance ??
      data.equity ??
      data.canUseAmount ??
      data.usableAmt ??
      data.assetBalance,
  );
}

async function getInstrument(): Promise<{
  minOrderVolume: number;
  minOrderCost: number;
  defaultLeverage: number;
  volumeTick: number;
  maxLeverage: number;
}> {
  const res = await http.get(
    `${futBase}/cfd/openApi/v1/pub/instrument?productGroup=${PRODUCT_GROUP}`,
  );
  const list = Array.isArray(res.data?.data) ? res.data.data : res.data;
  const btc = (list as any[])?.find(
    (r) => String(r?.symbol).toUpperCase() === SYMBOL,
  );
  if (!btc) throw new Error('BTCUSDT instrument not found');
  return {
    minOrderVolume: Number(btc.minOrderVolume) || 0.0001,
    minOrderCost: Number(btc.minOrderCost) || 1,
    defaultLeverage: Number(btc.defaultLeverage) || 20,
    volumeTick: Number(btc.volumeTick) || 0.0001,
    maxLeverage: Number(btc.maxLeverage) || 200,
  };
}

async function tryFutPaths(
  paths: string[],
  params: Record<string, string | number>,
  apiKey: string,
  secret: string,
  label: string,
): Promise<{ path: string; status: number; body: any } | null> {
  for (const p of paths) {
    const r = await futPost(p, params, apiKey, secret);
    const html = typeof r.body === 'string' && r.body.includes('<html');
    logStep(`${label} → ${p} (HTTP ${r.status})`, html ? r.body.slice(0, 120) : r.body);
    if (html || r.status === 404) continue;
    // Auth/permission errors still mean the path exists — return them
    if (r.status === 200 || r.body?.error_code != null || r.body?.msg != null) {
      return { path: p, ...r };
    }
  }
  return null;
}

async function main() {
  loadDotEnv();
  const apiKey = requireEnv('LBANK_API_KEY');
  const secret = requireEnv('LBANK_SECRET_KEY');
  console.log(
    `[lbank-live-smoke] api=${apiKey.slice(0, 8)}… name=${process.env.LBANK_API_NAME ?? '?'} LIVE`,
  );

  // --- 1) Spot balance ---
  let spotInfo = await spotPost(
    '/v2/supplement/user_info.do',
    {},
    apiKey,
    secret,
  );
  logStep('Spot user_info', { status: spotInfo.status, body: spotInfo.body });
  if (!isOk(spotInfo.body)) {
    throw new Error(
      `Spot auth/balance failed: ${JSON.stringify(spotInfo.body)}`,
    );
  }
  let spotUsdt = extractSpotUsdt(spotInfo.body);
  if (spotUsdt <= 0) {
    const alt = await spotPost(
      '/v2/supplement/user_info_account.do',
      {},
      apiKey,
      secret,
    );
    const usdtRow = Array.isArray(alt.body?.data?.balances)
      ? alt.body.data.balances.find(
          (r: any) => String(r?.asset).toLowerCase() === 'usdt',
        )
      : null;
    logStep('Spot user_info_account (usdt)', {
      uid: alt.body?.data?.uid,
      usdt: usdtRow,
      error_code: alt.body?.error_code ?? alt.body?.code,
    });
    if (isOk(alt.body)) {
      spotInfo = alt;
      spotUsdt = extractSpotUsdt(alt.body);
    }
  }
  if (spotUsdt <= 0) {
    const alt2 = await spotPost('/v2/user_info.do', {}, apiKey, secret);
    const legacyUsdt =
      alt2.body?.data?.usdt ?? alt2.body?.info?.usdt ?? alt2.body?.usdt;
    logStep('Spot user_info (legacy usdt)', legacyUsdt ?? '(none)');
    if (isOk(alt2.body)) {
      spotUsdt = extractSpotUsdt(alt2.body);
      if (spotUsdt <= 0) spotUsdt = parseUsdt(legacyUsdt?.free ?? legacyUsdt);
    }
  }
  console.log(`[balance] spot USDT usable ≈ ${spotUsdt}`);

  // Permissions smoke
  const restr = await spotPost(
    '/v2/supplement/api_Restrictions.do',
    {},
    apiKey,
    secret,
  );
  logStep('API restrictions', restr.body);

  // --- 2) Futures account (pick working host) ---
  const futAccount = await pickFuturesBase(apiKey, secret);
  if (!isOk(futAccount.body)) {
    throw new Error(
      `Futures account failed — check Futures permission / IP whitelist: ${JSON.stringify(futAccount.body)}`,
    );
  }
  let futUsdt = extractFutUsdt(futAccount.body);
  console.log(`[balance] futures USDT ≈ ${futUsdt}`);

  const instr = await getInstrument();
  logStep('BTCUSDT instrument', instr);
  const needFut = instr.minOrderCost + TRANSFER_BUFFER_USDT;

  // --- 3) Spot → futures transfer if needed ---
  if (futUsdt < needFut) {
    const amount = Math.min(
      Math.max(needFut - futUsdt, TRANSFER_BUFFER_USDT),
      spotUsdt,
    );
    if (amount < TRANSFER_BUFFER_USDT && spotUsdt < needFut) {
      throw new Error(
        `Insufficient USDT: spot=${spotUsdt} futures=${futUsdt} need≈${needFut}`,
      );
    }
    const amtStr = amount.toFixed(4);
    console.log(`[transfer] spot → futures ${amtStr} USDT`);

    // Futures-side transfer
    let xfer = await tryFutPaths(
      [
        '/cfd/openApi/v1/prv/transfer',
        '/cfd/openApi/v1/prv/assetTransfer',
      ],
      {
        asset: 'USDT',
        amount: amtStr,
        productGroup: PRODUCT_GROUP,
        transferType: 1, // common: 1 spot→swap
      },
      apiKey,
      secret,
      'Futures transfer',
    );
    if (!xfer || !isOk(xfer.body)) {
      // Alternate param shapes
      xfer = await tryFutPaths(
        ['/cfd/openApi/v1/prv/transfer'],
        {
          asset: 'USDT',
          amount: amtStr,
          productGroup: PRODUCT_GROUP,
          fromAccount: 'spot',
          toAccount: 'futures',
        },
        apiKey,
        secret,
        'Futures transfer alt',
      );
    }
    if (!xfer || !isOk(xfer.body)) {
      // Spot-side transfer endpoints
      const spotXferPaths = [
        '/v2/supplement/transfer.do',
        '/v2/bank/transfer.do',
        '/v2/spot/wallet/transfer.do',
      ];
      let spotOk = false;
      for (const p of spotXferPaths) {
        const variants: Record<string, string | number>[] = [
          {
            assetCode: 'usdt',
            amount: amtStr,
            fromAccountType: 'spot',
            toAccountType: 'futures',
          },
          {
            coin: 'usdt',
            amount: amtStr,
            type: '1',
            toAccount: 'futures',
          },
          {
            asset: 'usdt',
            amount: amtStr,
            transferType: 'SPOT_FUTURE',
          },
        ];
        for (const params of variants) {
          const r = await spotPost(p, params, apiKey, secret);
          logStep(`Spot transfer ${p}`, r.body);
          if (isOk(r.body)) {
            spotOk = true;
            break;
          }
        }
        if (spotOk) break;
      }
      if (!spotOk) {
        throw new Error(
          `Could not transfer spot→futures. Move ≥${needFut} USDT to futures in the LBank UI, then re-run.`,
        );
      }
    }
    await sleep(1500);
    const again = await futPost(
      futAccount.path,
      { asset: 'USDT', productGroup: PRODUCT_GROUP },
      apiKey,
      secret,
    );
    futUsdt = extractFutUsdt(again.body);
    console.log(`[balance] futures USDT after transfer ≈ ${futUsdt}`);
    if (futUsdt < instr.minOrderCost) {
      throw new Error(
        `Futures USDT still too low (${futUsdt}) after transfer`,
      );
    }
  }

  // --- 4) Leverage (lowest first) ---
  const leverageCandidates = [1, 2, 3, 5, Math.max(1, Math.floor(instr.defaultLeverage))];
  let leverage = leverageCandidates[0];
  let levOk = false;
  for (const lev of leverageCandidates) {
    const r = await tryFutPaths(
      [
        '/cfd/openApi/v1/prv/changeLeverage',
        '/cfd/openApi/v1/prv/leverage',
        '/cfd/openApi/v1/prv/setLeverage',
      ],
      {
        symbol: SYMBOL,
        leverage: lev,
        productGroup: PRODUCT_GROUP,
        openType: 2, // cross (common default)
      },
      apiKey,
      secret,
      `Set leverage ${lev}x`,
    );
    if (r && isOk(r.body)) {
      leverage = lev;
      levOk = true;
      break;
    }
  }
  if (!levOk) {
    leverage = Math.max(1, Math.floor(instr.defaultLeverage));
    console.warn(
      `[leverage] set endpoints rejected — proceeding with leverage=${leverage} on order payload`,
    );
  } else {
    console.log(`[leverage] using ${leverage}x`);
  }

  const volume = instr.minOrderVolume;

  // --- 5) Open min long ---
  const openVariants: Array<{
    path: string;
    params: Record<string, string | number>;
  }> = [
    {
      path: '/cfd/openApi/v1/prv/placeOrder',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        side: 'buy',
        orderType: 2, // market
        price: 0,
        volume,
        leverage,
        openType: 2, // cross
        positionType: 1, // open
      },
    },
    {
      path: '/cfd/openApi/v1/prv/placeOrder',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        side: 'buy',
        type: 'MARKET',
        volume,
        leverage,
        openType: 2,
        offset: 'open',
      },
    },
    {
      path: '/cfd/openApi/v1/prv/order',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        side: 'buy',
        orderType: 'MARKET',
        volume,
        leverage,
        openType: 2,
        positionSide: 'LONG',
      },
    },
  ];

  let openRes: { path: string; body: any } | null = null;
  for (const v of openVariants) {
    const r = await futPost(v.path, v.params, apiKey, secret);
    logStep(`Open ${v.path}`, r.body);
    if (isOk(r.body)) {
      openRes = { path: v.path, body: r.body };
      break;
    }
  }
  if (!openRes) {
    throw new Error('Failed to open BTCUSDT min position — see logs above');
  }
  console.log('[open] success');

  await sleep(2000);

  // --- 6) Positions + close ---
  const pos = await tryFutPaths(
    [
      '/cfd/openApi/v1/prv/position',
      '/cfd/openApi/v1/prv/getPosition',
      '/cfd/openApi/v1/prv/positionList',
      '/cfd/openApi/v1/prv/getPositionList',
    ],
    { productGroup: PRODUCT_GROUP, symbol: SYMBOL },
    apiKey,
    secret,
    'Positions',
  );

  const closeVariants: Array<{
    path: string;
    params: Record<string, string | number>;
  }> = [
    {
      path: '/cfd/openApi/v1/prv/closePosition',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        volume,
        side: 'sell',
        orderType: 2,
        price: 0,
        openType: 2,
      },
    },
    {
      path: '/cfd/openApi/v1/prv/closeAllPosition',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
      },
    },
    {
      path: '/cfd/openApi/v1/prv/placeOrder',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        side: 'sell',
        orderType: 2,
        price: 0,
        volume,
        leverage,
        openType: 2,
        positionType: 2, // close
      },
    },
    {
      path: '/cfd/openApi/v1/prv/placeOrder',
      params: {
        symbol: SYMBOL,
        productGroup: PRODUCT_GROUP,
        side: 'sell',
        type: 'MARKET',
        volume,
        openType: 2,
        offset: 'close',
        reduceOnly: 'true',
      },
    },
  ];

  let closeRes: any = null;
  for (const v of closeVariants) {
    const r = await futPost(v.path, v.params, apiKey, secret);
    logStep(`Close ${v.path}`, r.body);
    if (isOk(r.body)) {
      closeRes = r.body;
      break;
    }
  }
  if (!closeRes) {
    throw new Error(
      `Opened but FAILED to close — close manually on LBank. open=${JSON.stringify(openRes.body)} pos=${JSON.stringify(pos?.body)}`,
    );
  }

  const finalSpot = await spotPost(
    '/v2/supplement/user_info.do',
    {},
    apiKey,
    secret,
  );
  const finalFut = await futPost(
    futAccount.path,
    { asset: 'USDT', productGroup: PRODUCT_GROUP },
    apiKey,
    secret,
  );

  logStep('DONE — final spot USDT', extractSpotUsdt(finalSpot.body));
  logStep('DONE — final futures USDT', extractFutUsdt(finalFut.body));
  logStep('DONE — open result', openRes.body);
  logStep('DONE — close result', closeRes);
  console.log('\n[lbank-live-smoke] SUCCESS');
}

main().catch((err) => {
  console.error('\n[lbank-live-smoke] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
