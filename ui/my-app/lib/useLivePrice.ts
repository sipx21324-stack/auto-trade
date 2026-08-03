"use client";

import { useEffect, useState } from "react";

/**
 * Live futures mark for PnL / terminal.
 * Prefer Toobit futures mark so user PnL tracks the exchange.
 */
const REST_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== "undefined" ? "" : "http://localhost:5000");

export function useLivePrice(symbol = "BTC-SWAP-USDT"): number | null {
  const [price, setPrice] = useState<number | null>(null);
  const contract = symbol.trim().toUpperCase() || "BTC-SWAP-USDT";

  useEffect(() => {
    let active = true;
    setPrice(null);

    const apply = (p: number | null) => {
      if (active && p != null && Number.isFinite(p) && p > 0) setPrice(p);
    };

    const poll = async () => {
      try {
        const path = `/toobit/market/mark-price?symbol=${encodeURIComponent(contract)}`;
        const url =
          typeof window !== "undefined"
            ? `/api${path}`
            : `${REST_BASE}${path}`;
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
  }, [contract]);

  return price;
}
