"use client";

import { io, type Socket } from "socket.io-client";

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

let socket: Socket | null = null;
let refCount = 0;

export function getToobitMarketSocket(): Socket {
  if (!socket) {
    // Reuse existing nginx-proxied Socket.IO path; Toobit lives in /toobit ns
    socket = io(`${WS_BASE}/toobit`, {
      path: "/market-ws",
      transports: ["websocket", "polling"],
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5_000,
    });
  }
  return socket;
}

/** Retain shared socket (ref-counted). Returns release fn. */
export function retainToobitMarketSocket(): () => void {
  refCount += 1;
  const s = getToobitMarketSocket();
  if (!s.connected) s.connect();
  return () => {
    refCount = Math.max(0, refCount - 1);
    if (refCount === 0 && socket) {
      // Keep connection warm briefly — desk remounts often
      window.setTimeout(() => {
        if (refCount === 0 && socket && !socket.hasListeners("depth")) {
          socket.disconnect();
        }
      }, 8_000);
    }
  };
}

export type LiveDepth = {
  symbol: string;
  bids: Array<{ price: number; qty: number }>;
  asks: Array<{ price: number; qty: number }>;
  ts: number;
};

export type LiveTrade = {
  symbol?: string;
  price: number;
  qty: number;
  time: number;
  isBuyerMaker: boolean;
  side: "buy" | "sell";
  id?: string;
};

export type LiveMark = {
  symbol: string;
  price: number;
  ts: number;
};

export type LiveTicker = {
  symbol: string;
  last: number;
  high: number;
  low: number;
  open: number;
  volumeBase: number;
  volumeQuote: number;
  change24hPct: number;
  ts: number;
};
