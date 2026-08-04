"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import {
  getToobitMarketSocket,
  retainToobitMarketSocket,
  type LiveDepth,
  type LiveMark,
  type LiveTicker,
  type LiveTrade,
} from "@/lib/toobit-market-socket";

const MAX_TRADES = 80;

/**
 * Realtime Toobit/BingX market stream for the futures desk.
 * Socket.IO path `/market-ws` namespace `/toobit`.
 */
export function useToobitMarketStream(symbol: string) {
  const contract = normalizeFuturesSymbol(symbol);
  const [depth, setDepth] = useState<LiveDepth | null>(null);
  const [mark, setMark] = useState<number | null>(null);
  /** Last traded / ticker close — moves on every print. */
  const [last, setLast] = useState<number | null>(null);
  const [ticker, setTicker] = useState<LiveTicker | null>(null);
  const [trades, setTrades] = useState<LiveTrade[]>([]);
  const [connected, setConnected] = useState(false);
  const tradeFlashIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    setDepth(null);
    setMark(null);
    setLast(null);
    setTicker(null);
    setTrades([]);
    tradeFlashIds.current = new Set();

    const release = retainToobitMarketSocket();
    const sock = getToobitMarketSocket();

    const onConnect = () => {
      setConnected(true);
      sock.emit("subscribe", { symbol: contract });
    };
    const onDisconnect = () => setConnected(false);

    const onDepth = (payload: LiveDepth) => {
      if (!payload || normalizeFuturesSymbol(payload.symbol) !== contract) return;
      setDepth(payload);
      const bid = payload.bids?.[0]?.price ?? 0;
      const ask = payload.asks?.[0]?.price ?? 0;
      if (bid > 0 && ask > 0) {
        // Keep last fresh from book when prints are quiet
        setLast((prev) => prev ?? (bid + ask) / 2);
      }
    };
    const onMark = (payload: LiveMark) => {
      if (!payload || normalizeFuturesSymbol(payload.symbol) !== contract) return;
      if (payload.price > 0) setMark(payload.price);
    };
    const onTicker = (payload: LiveTicker) => {
      if (!payload || normalizeFuturesSymbol(payload.symbol) !== contract) return;
      setTicker(payload);
      if (payload.last > 0) setLast(payload.last);
    };
    const onTradesSnapshot = (payload: {
      symbol: string;
      trades: LiveTrade[];
    }) => {
      if (
        !payload ||
        normalizeFuturesSymbol(payload.symbol) !== contract ||
        !Array.isArray(payload.trades)
      ) {
        return;
      }
      setTrades(payload.trades.slice(0, MAX_TRADES));
      const top = payload.trades[0];
      if (top?.price > 0) setLast(top.price);
    };
    const onTrade = (payload: LiveTrade & { symbol?: string }) => {
      if (
        payload.symbol &&
        normalizeFuturesSymbol(payload.symbol) !== contract
      ) {
        return;
      }
      if (!(payload.price > 0) || !(payload.qty > 0)) return;
      const id =
        payload.id ??
        `${payload.time}|${payload.price}|${payload.qty}|${payload.side}`;
      tradeFlashIds.current.add(id);
      setLast(payload.price);
      setTrades((prev) => {
        if (
          prev.some(
            (t) =>
              (t.id ?? `${t.time}|${t.price}|${t.qty}|${t.side}`) === id,
          )
        ) {
          return prev;
        }
        return [{ ...payload, id }, ...prev].slice(0, MAX_TRADES);
      });
      window.setTimeout(() => tradeFlashIds.current.delete(id), 700);
    };

    sock.on("connect", onConnect);
    sock.on("disconnect", onDisconnect);
    sock.on("depth", onDepth);
    sock.on("mark", onMark);
    sock.on("ticker", onTicker);
    sock.on("trade", onTrade);
    sock.on("tradesSnapshot", onTradesSnapshot);

    if (sock.connected) onConnect();
    else sock.connect();

    // REST fallback if socket stays quiet
    let alive = true;
    const fallback = async () => {
      if (!alive || sock.connected) return;
      try {
        const res = await fetch(
          `/api/toobit/market/mark-price?symbol=${encodeURIComponent(contract)}`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const body = (await res.json()) as { price?: string | number };
        const p = Number(body.price);
        if (p > 0) {
          setMark(p);
          setLast((prev) => prev ?? p);
        }
      } catch {
        /* ignore */
      }
    };
    const fallbackTimer = window.setInterval(() => void fallback(), 2_500);
    void fallback();

    return () => {
      alive = false;
      window.clearInterval(fallbackTimer);
      sock.emit("unsubscribe", { symbol: contract });
      sock.off("connect", onConnect);
      sock.off("disconnect", onDisconnect);
      sock.off("depth", onDepth);
      sock.off("mark", onMark);
      sock.off("ticker", onTicker);
      sock.off("trade", onTrade);
      sock.off("tradesSnapshot", onTradesSnapshot);
      release();
    };
  }, [contract]);

  return {
    depth,
    mark,
    last,
    ticker,
    trades,
    connected,
    isNewTrade: (id: string) => tradeFlashIds.current.has(id),
  };
}
