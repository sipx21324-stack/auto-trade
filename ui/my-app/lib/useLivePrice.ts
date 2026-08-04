"use client";

import { useEffect, useState } from "react";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import {
  getToobitMarketSocket,
  retainToobitMarketSocket,
} from "@/lib/toobit-market-socket";

/**
 * Live futures mark for PnL / terminal.
 * Prefers Socket.IO push; REST every 10s as fallback.
 */
const REST_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (typeof window !== "undefined" ? "" : "http://localhost:5000");

export function useLivePrice(symbol = "BTC-SWAP-USDT"): number | null {
  const [price, setPrice] = useState<number | null>(null);
  const contract = normalizeFuturesSymbol(symbol);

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

    const release = retainToobitMarketSocket();
    const sock = getToobitMarketSocket();

    const onMark = (payload: { symbol?: string; price?: number }) => {
      if (
        payload?.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      apply(Number(payload?.price));
    };
    const onTicker = (payload: { symbol?: string; last?: number }) => {
      if (
        payload?.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      apply(Number(payload?.last));
    };
    const onTrade = (payload: { symbol?: string; price?: number }) => {
      if (
        payload?.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      apply(Number(payload?.price));
    };
    const onConnect = () => {
      sock.emit("subscribe", { symbol: contract });
    };

    sock.on("connect", onConnect);
    sock.on("mark", onMark);
    sock.on("ticker", onTicker);
    sock.on("trade", onTrade);
    if (sock.connected) onConnect();
    else sock.connect();

    void poll();
    const pollTimer = setInterval(() => void poll(), 5_000);

    return () => {
      active = false;
      clearInterval(pollTimer);
      sock.emit("unsubscribe", { symbol: contract });
      sock.off("connect", onConnect);
      sock.off("mark", onMark);
      sock.off("ticker", onTicker);
      sock.off("trade", onTrade);
      release();
    };
  }, [contract]);

  return price;
}
