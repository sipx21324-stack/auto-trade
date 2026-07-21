"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { api } from "./api-client";

export type OHLCV = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
};

export type HeikinAshi = {
  open: number;
  high: number;
  low: number;
  close: number;
};

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

function snapToBarStart(timeMs: number, resolution: string): number {
  const res = parseInt(resolution, 10);
  if (!res || res <= 0) return timeMs;
  const periodMs = res * 60 * 1000;
  return Math.floor(timeMs / periodMs) * periodMs;
}

function computeHA(prior: HeikinAshi | null, candle: OHLCV): HeikinAshi {
  const haClose = (candle.open + candle.high + candle.low + candle.close) / 4;
  if (!prior) {
    return {
      open: (candle.open + candle.close) / 2,
      high: candle.high,
      low: candle.low,
      close: haClose,
    };
  }
  const haOpen = (prior.open + prior.close) / 2;
  return {
    open: haOpen,
    high: Math.max(candle.high, haOpen, haClose),
    low: Math.min(candle.low, haOpen, haClose),
    close: haClose,
  };
}

async function fetchKlines(resolution: string): Promise<OHLCV[]> {
  try {
    const res = await api.get<
      | { time: number; open: number; high: number; low: number; close: number }[]
      | {
          bars?: {
            time: number;
            open: number;
            high: number;
            low: number;
            close: number;
          }[];
        }
    >(`/market/klines/btc_usdt`, {
      params: { resolution, size: 20 },
    });
    const raw = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.data?.bars)
        ? res.data.bars
        : [];
    return raw.map((b) => ({
      time: b.time,
      open: Number(b.open),
      high: Number(b.high),
      low: Number(b.low),
      close: Number(b.close),
    }));
  } catch {
    return [];
  }
}

function buildHAChain(klines: OHLCV[]): HeikinAshi[] {
  const chain: HeikinAshi[] = [];
  for (const k of klines) {
    const prev = chain.length > 0 ? chain[chain.length - 1] : null;
    chain.push(computeHA(prev, k));
  }
  return chain;
}

export type LiveDebugEntry = {
  ts: string;
  event: string;
  detail?: string;
};

type LiveCandleState = {
  candle: OHLCV | null;
  ha: HeikinAshi | null;
  live: boolean;
  wsStatus: string;
  debugLog: LiveDebugEntry[];
};

/**
 * Maintains a real-time OHLC candle + Heikin-Ashi conversion
 * for a specific timeframe resolution.
 */
export function useLiveHeikinAshi(resolution: string): LiveCandleState {
  const [candle, setCandle] = useState<OHLCV | null>(null);
  const [ha, setHa] = useState<HeikinAshi | null>(null);
  const [live, setLive] = useState(false);
  const [wsStatus, setWsStatus] = useState("idle");
  const [debugLog, setDebugLog] = useState<LiveDebugEntry[]>([]);
  const haChainRef = useRef<HeikinAshi[]>([]);
  const currentBarRef = useRef<OHLCV | null>(null);
  const tickCountRef = useRef(0);

  const addLog = (event: string, detail?: string) => {
    const ts = new Date().toLocaleTimeString("en-US", { hour12: false });
    setDebugLog((prev) => [{ ts, event, detail }, ...prev].slice(0, 40));
  };

  // Fetch historical klines on mount / resolution change
  useEffect(() => {
    let cancelled = false;

    (async () => {
      addLog("klines-fetch", `resolution=${resolution}`);
      const klines = await fetchKlines(resolution);
      if (cancelled) return;

      if (klines.length === 0) {
        addLog("klines-empty", "No klines returned — check REST endpoint");
        return;
      }

      addLog("klines-ok", `${klines.length} bars, last close=${klines[klines.length - 1].close}`);

      const haChain = buildHAChain(klines);
      haChainRef.current = haChain;

      const last = klines[klines.length - 1];
      currentBarRef.current = last;
      setCandle(last);
      setHa(haChain[haChain.length - 1]);
    })();

    return () => { cancelled = true; };
  }, [resolution]);

  // WebSocket for tick-by-tick updates
  useEffect(() => {
    setWsStatus("connecting");
    addLog("ws-init", `WS_BASE=${WS_BASE}, path=/market-ws`);

    const socket = io(WS_BASE, {
      path: "/market-ws",
      transports: ["polling", "websocket"],
    });

    socket.on("connect", () => {
      setLive(true);
      setWsStatus("connected");
      tickCountRef.current = 0;
      addLog("ws-connected", `socket.id=${socket.id}`);
    });

    socket.on("disconnect", (reason) => {
      setLive(false);
      setWsStatus(`disconnected: ${reason}`);
      addLog("ws-disconnected", reason);
    });

    socket.on("connect_error", (err) => {
      setWsStatus(`error: ${err.message}`);
      addLog("ws-error", err.message);
    });

    socket.on("btc-price", (msg: { price?: number }) => {
      tickCountRef.current += 1;

      if (typeof msg.price !== "number" || !Number.isFinite(msg.price)) {
        addLog("btc-price-skip", `invalid msg: ${JSON.stringify(msg)}`);
        return;
      }

      const price = msg.price;
      const now = Date.now();
      const barStart = snapToBarStart(now, resolution);
      const prev = currentBarRef.current;

      // Log every tick for first 20, then every 10th
      if (tickCountRef.current <= 20 || tickCountRef.current % 10 === 0) {
        addLog("btc-price", `tick#${tickCountRef.current} price=${price} bar=${barStart}`);
      }

      const bar: OHLCV = {
        time: barStart,
        open: prev?.time === barStart ? prev.open : price,
        high: prev?.time === barStart ? Math.max(prev.high, price) : price,
        low: prev?.time === barStart ? Math.min(prev.low, price) : price,
        close: price,
      };
      currentBarRef.current = bar;
      setCandle({ ...bar });

      // Compute HA: if new bar, keep the last HA as prior; if same bar, use chain[-2]
      const chain = haChainRef.current;
      const priorHa = chain.length >= 2 ? chain[chain.length - 2] : (chain.length === 1 ? chain[0] : null);

      if (prev?.time !== barStart) {
        // New candle started — push the previous completed HA into chain
        if (haChainRef.current.length > 0) {
          const lastChainHa = chain[chain.length - 1];
          haChainRef.current = [lastChainHa]; // Reset chain, keep last as prior
        }
      }

      const currentPrior = haChainRef.current.length > 0 ? haChainRef.current[haChainRef.current.length - 1] : null;
      const liveHa = computeHA(currentPrior, bar);
      setHa({ ...liveHa });
    });

    return () => {
      socket.disconnect();
    };
  }, [resolution]);

  return { candle, ha, live, wsStatus, debugLog };
}