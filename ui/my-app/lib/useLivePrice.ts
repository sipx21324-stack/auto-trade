"use client";

import { useEffect, useState } from "react";

/**
 * Live BTC mark for PnL / terminal.
 * Prefer Toobit futures mark (same book as live Auto fills) so user PnL
 * tracks the exchange instead of LBank spot basis.
 */
const REST_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== "undefined" ? "" : "http://localhost:5000");

const MARK_PATH = "/toobit/market/mark-price?symbol=BTC-SWAP-USDT";

export function useLivePrice(): number | null {
  const [price, setPrice] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    const apply = (p: number | null) => {
      if (active && p != null && Number.isFinite(p) && p > 0) setPrice(p);
    };

    const poll = async () => {
      try {
        // Prefer same-origin /api rewrite when in browser.
        const url =
          typeof window !== "undefined"
            ? `/api${MARK_PATH}`
            : `${REST_BASE}${MARK_PATH}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { price?: string | number };
        const p = Number(data.price);
        if (Number.isFinite(p)) apply(p);
      } catch {
        /* keep last good price */
      }
    };

    void poll();
    const pollTimer = setInterval(() => void poll(), 2500);
    return () => {
      active = false;
      clearInterval(pollTimer);
    };
  }, []);

  return price;
}
