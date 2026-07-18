"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

// IMPORTANT: this hook runs in the BROWSER. Only NEXT_PUBLIC_* env vars are
// embedded into the client bundle. A plain `BACKEND_URL` is server-only and
// gets stripped out, which is exactly why the old code fell back to
// http://localhost:5000 and every REST poll failed with ERR_CONNECTION_REFUSED.
const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

// Resolve the REST base from a PUBLIC var. Prefer NEXT_PUBLIC_API_URL; if it is
// missing, reuse the WebSocket URL's origin (both point at the deployed backend)
// so the fallback poll hits the real server instead of localhost.
const REST_BASE =
  process.env.NEXT_PUBLIC_API_URL ??
  (WS_BASE.startsWith("http") ? WS_BASE : "http://localhost:5000");

// Debug aid: log the resolved endpoints once so it is obvious which host the
// client is actually talking to (this is the first thing to check on failure).
console.debug(
  "[useLivePrice] endpoints → WS:",
  WS_BASE,
  "| REST:",
  REST_BASE,
);

/**
 * Live BTC/USDT price. Prefers the Socket.IO gateway, but falls back to
 * polling the REST ticker so the terminal never gets stuck waiting for a
 * websocket connection that may be slow or unavailable.
 */
export function useLivePrice(): number | null {
  const [price, setPrice] = useState<number | null>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let active = true;

    const apply = (p: number | null) => {
      if (active && p != null) {
        console.debug("[useLivePrice] price update:", p);
        setPrice(p);
      }
    };

    // REST fallback: poll the ticker even if the socket never connects.
    // This is the safety net that keeps the terminal usable when the WS fails.
    const poll = async () => {
      try {
        const res = await fetch(`${REST_BASE}/market/ticker/btc_usdt`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as { price?: string | number };
        const p = Number(data.price);
        if (Number.isFinite(p)) apply(p);
      } catch (err) {
        // Most likely a CORS / network failure. The socket may still deliver.
        console.warn("[useLivePrice] REST poll failed:", err);
      }
    };

    poll();
    const pollTimer = setInterval(poll, 4000);

    // Socket.IO: takes over once connected and starts streaming.
    // NOTE: do NOT force transports:["websocket"]. The deployed backend sits
    // behind a proxy that rejects the raw WS upgrade, so the connection fails
    // outright. Letting socket.io start on polling (which works through the
    // proxy) and upgrade only when possible keeps the stream alive.
    const socket = io(WS_BASE, {
      path: "/market-ws",
      transports: ["polling", "websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      console.debug("[useLivePrice] socket connected:", socket.id);
    });
    socket.on("connect_error", (err) => {
      // Expected when the WS upgrade is blocked; polling fallback handles it.
      console.warn("[useLivePrice] socket connect_error:", err.message);
    });
    socket.on("btc-price", (msg: { price?: number }) => {
      if (msg && typeof msg.price === "number") apply(msg.price);
    });

    return () => {
      active = false;
      clearInterval(pollTimer);
      socket.disconnect();
    };
  }, []);

  return price;
}
