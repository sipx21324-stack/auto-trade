"use client";

export type BookLevel = { price: number; qty: number };

export type DepthBook = {
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  ts: number;
};

export type MarketTrade = {
  price: number;
  qty: number;
  time: number;
  isBuyerMaker: boolean;
  side: "buy" | "sell";
};

export type MoverKind = "pullback" | "rally" | "newHigh" | "newLow";

export type MoverRow = {
  symbol: string;
  underlying: string;
  displayName: string | null;
  iconUrl: string | null;
  last: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volumeQuote: number;
  kind: MoverKind;
  label: string;
  pullbackPct: number;
  updatedAt: number;
};

export function fmtBookPrice(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1000) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  if (n >= 1) {
    return n.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 4,
    maximumFractionDigits: 8,
  });
}

export function fmtBookQty(n: number, max = 4) {
  if (!Number.isFinite(n) || n === 0) return "0";
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: max });
}

export function fmtTradeTime(ms: number) {
  if (!(ms > 0)) return "—";
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Suggest tick sizes from mid price. */
export function precisionOptions(mid: number): number[] {
  if (!(mid > 0)) return [0.01, 0.1, 1];
  if (mid >= 1000) return [0.1, 1, 10, 50];
  if (mid >= 100) return [0.01, 0.1, 1, 5];
  if (mid >= 1) return [0.0001, 0.001, 0.01, 0.1];
  if (mid >= 0.01) return [0.000001, 0.00001, 0.0001, 0.001];
  return [0.0000001, 0.000001, 0.00001, 0.0001];
}

export function groupLevels(
  levels: BookLevel[],
  tick: number,
  side: "bid" | "ask",
): BookLevel[] {
  if (!(tick > 0)) return levels;
  const map = new Map<number, number>();
  for (const lv of levels) {
    const bucket =
      side === "bid"
        ? Math.floor(lv.price / tick) * tick
        : Math.ceil(lv.price / tick) * tick;
    // Avoid float noise
    const key = Number(bucket.toPrecision(12));
    map.set(key, (map.get(key) ?? 0) + lv.qty);
  }
  const out = [...map.entries()].map(([price, qty]) => ({ price, qty }));
  return side === "bid"
    ? out.sort((a, b) => b.price - a.price)
    : out.sort((a, b) => a.price - b.price);
}

export function withCumulative(levels: BookLevel[]): Array<BookLevel & { total: number }> {
  let sum = 0;
  return levels.map((lv) => {
    sum += lv.qty * lv.price;
    return { ...lv, total: sum };
  });
}

type OverviewRow = {
  symbol: string;
  underlying?: string;
  displayName?: string | null;
  iconUrl?: string | null;
  last?: number | null;
  change24hPct?: number | null;
  high24h?: number | null;
  low24h?: number | null;
  volumeQuote?: number | null;
  sparkline?: number[];
};

/**
 * Classify markets into MEXC-style movers:
 * new high / new low / rally / pullback.
 */
export function classifyMovers(rows: OverviewRow[]): MoverRow[] {
  const now = Date.now();
  const out: MoverRow[] = [];

  for (const r of rows) {
    const last = Number(r.last ?? 0);
    const high = Number(r.high24h ?? 0);
    const low = Number(r.low24h ?? 0);
    const chg = Number(r.change24hPct ?? 0);
    const vol = Number(r.volumeQuote ?? 0);
    if (!(last > 0) || !r.symbol?.includes("-SWAP-")) continue;

    const spark = Array.isArray(r.sparkline) ? r.sparkline.filter((n) => n > 0) : [];
    const sparkPeak = spark.length ? Math.max(...spark) : 0;
    const sparkTail = spark.length >= 3 ? spark[spark.length - 1]! : last;
    const pullbackFromHigh =
      high > 0 ? ((high - last) / high) * 100 : 0;
    const nearHigh = high > 0 && last >= high * 0.997;
    const nearLow = low > 0 && last <= low * 1.003;

    const push = (kind: MoverKind, label: string) => {
      out.push({
        symbol: r.symbol,
        underlying: r.underlying || r.symbol.replace(/-SWAP-.*$/, ""),
        displayName: r.displayName ?? null,
        iconUrl: r.iconUrl ?? null,
        last,
        change24hPct: chg,
        high24h: high,
        low24h: low,
        volumeQuote: vol,
        kind,
        label,
        pullbackPct: pullbackFromHigh,
        updatedAt: now,
      });
    };

    if (nearHigh && chg >= 0) {
      push("newHigh", "Today High");
    } else if (nearLow && chg <= 0) {
      push("newLow", "Today Low");
    } else if (chg >= 4) {
      push("rally", "Rally");
    } else if (
      pullbackFromHigh >= 4 &&
      (chg > 0 || (sparkPeak > 0 && sparkTail < sparkPeak * 0.96))
    ) {
      push("pullback", "Pullback");
    } else if (chg <= -4) {
      // Strong dump counts as new-low momentum when not already tagged
      if (nearLow) push("newLow", "Today Low");
      else if (pullbackFromHigh >= 6) push("pullback", "Pullback");
    }
  }

  // Prefer liquid + extreme moves
  return out.sort((a, b) => {
    const score = (m: MoverRow) => {
      const mag =
        m.kind === "pullback"
          ? m.pullbackPct
          : Math.abs(m.change24hPct);
      return mag * 2 + Math.log10(Math.max(1, m.volumeQuote));
    };
    return score(b) - score(a);
  });
}
