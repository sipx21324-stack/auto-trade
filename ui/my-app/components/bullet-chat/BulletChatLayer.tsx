"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { io, type Socket } from "socket.io-client";
import { ArrowDown, ArrowUp, Send } from "lucide-react";
import { api } from "@/lib/api-client";

const MAX_LEN = 50;
const LANE_COUNT = 7;
const FLIGHT_MS = 14_000;

function wsBase(): string {
  if (typeof window === "undefined") {
    return process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";
  }
  const fromEnv = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const { protocol, hostname } = window.location;
  if (hostname === "localhost" || hostname === "127.0.0.1") {
    return `${protocol}//${hostname}:5000`;
  }
  return window.location.origin;
}

export type BulletSentiment = "bullish" | "bearish" | "neutral";

export type BulletMessage = {
  id: number;
  symbol: string;
  displayName: string;
  body: string;
  sentiment: BulletSentiment;
  createdAt: string;
};

type FlyingBullet = BulletMessage & {
  key: string;
  lane: number;
  durationMs: number;
};

type Props = {
  symbol: string;
  className?: string;
};

export function BulletChatLayer({ symbol, className = "" }: Props) {
  const [flying, setFlying] = useState<FlyingBullet[]>([]);
  const [text, setText] = useState("");
  const [sentiment, setSentiment] = useState<BulletSentiment>("bearish");
  const [err, setErr] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const laneBusyUntil = useRef<number[]>(Array(LANE_COUNT).fill(0));
  const socketRef = useRef<Socket | null>(null);
  const seenIds = useRef<Set<number>>(new Set());
  const spawnRef = useRef<(msg: BulletMessage) => void>(() => {});

  const pickLane = useCallback(() => {
    const now = Date.now();
    let best = 0;
    let bestAt = Infinity;
    for (let i = 0; i < LANE_COUNT; i++) {
      const until = laneBusyUntil.current[i] ?? 0;
      if (until <= now) {
        laneBusyUntil.current[i] = now + 2_200;
        return i;
      }
      if (until < bestAt) {
        bestAt = until;
        best = i;
      }
    }
    laneBusyUntil.current[best] = now + 2_200;
    return best;
  }, []);

  const spawn = useCallback(
    (msg: BulletMessage) => {
      if (!msg?.id || !msg.body) return;
      if (seenIds.current.has(msg.id)) return;
      seenIds.current.add(msg.id);
      if (seenIds.current.size > 400) {
        seenIds.current = new Set([...seenIds.current].slice(-200));
      }
      const lane = pickLane();
      const durationMs = FLIGHT_MS + (lane % 3) * 800;
      const key = `${msg.id}-${Date.now()}-${lane}`;
      setFlying((prev) => [...prev.slice(-48), { ...msg, key, lane, durationMs }]);
      window.setTimeout(() => {
        setFlying((prev) => prev.filter((b) => b.key !== key));
      }, durationMs + 400);
    },
    [pickLane],
  );

  spawnRef.current = spawn;

  useEffect(() => {
    const sym = symbol.trim().toUpperCase();
    if (!sym) return;
    let cancelled = false;
    const timers: number[] = [];

    void api
      .get<BulletMessage[]>("/bullet-chat/recent", {
        params: { symbol: sym, limit: 24 },
      })
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        rows.slice(-10).forEach((m, i) => {
          timers.push(
            window.setTimeout(() => spawnRef.current(m), 400 + i * 650),
          );
        });
      })
      .catch(() => {
        /* offline ok */
      });

    const socket = io(wsBase(), {
      path: "/bullet-chat-ws",
      transports: ["websocket", "polling"],
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 1500,
    });
    socketRef.current = socket;

    const join = () => socket.emit("join", { symbol: sym });
    socket.on("connect", join);
    if (socket.connected) join();

    socket.on("bullet:new", (msg: BulletMessage) => {
      if (!msg?.id) return;
      if (String(msg.symbol).toUpperCase() !== sym) return;
      spawnRef.current(msg);
    });

    return () => {
      cancelled = true;
      timers.forEach((t) => window.clearTimeout(t));
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [symbol]);

  function send() {
    const body = text.trim().slice(0, MAX_LEN);
    if (!body) return;
    setErr(null);
    startTransition(async () => {
      try {
        const { data } = await api.post<BulletMessage>("/bullet-chat", {
          symbol: symbol.trim().toUpperCase(),
          body,
          sentiment,
        });
        setText("");
        if (data?.id) spawnRef.current(data);
      } catch (e: unknown) {
        const msg =
          (e as { response?: { data?: { message?: string | string[] } } })
            ?.response?.data?.message ?? "Send failed — login required";
        setErr(Array.isArray(msg) ? msg.join(", ") : String(msg));
      }
    });
  }

  const left = MAX_LEN - text.length;

  return (
    <>
      {/* Flying bullets over candle area only (below toolbar) */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-14 top-9 z-[10] overflow-hidden ${className}`}
      >
        {flying.map((b) => (
          <div
            key={b.key}
            className="bullet-fly absolute top-0"
            style={{
              top: `${4 + b.lane * (88 / LANE_COUNT)}%`,
              animationDuration: `${b.durationMs}ms`,
            }}
          >
            <span
              className={`inline-flex max-w-[min(92vw,460px)] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium shadow-[0_4px_20px_rgba(0,0,0,0.45)] backdrop-blur-md ${
                b.sentiment === "bullish"
                  ? "border-emerald-400/40 bg-[#1a2e24]/92 text-zinc-50"
                  : b.sentiment === "bearish"
                    ? "border-rose-400/40 bg-[#2a161a]/92 text-zinc-50"
                    : "border-sky-400/30 bg-[#1a222c]/92 text-zinc-50"
              }`}
            >
              <span className="shrink-0 font-semibold text-zinc-300">
                {b.displayName}
              </span>
              <span className="truncate text-zinc-50">{b.body}</span>
              {b.sentiment === "bullish" ? (
                <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
                  <ArrowUp size={11} strokeWidth={3} />
                </span>
              ) : b.sentiment === "bearish" ? (
                <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-rose-500 text-white">
                  <ArrowDown size={11} strokeWidth={3} />
                </span>
              ) : null}
            </span>
          </div>
        ))}
      </div>

      {/* Composer — in-flow via sticky bottom inside flex parent; absolute here for overlay desks */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-[30] border-t border-white/[0.08] bg-[#0b0b0d]/95 px-2 py-2 backdrop-blur-md sm:px-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/[0.12] bg-[#121214] px-3">
            <input
              type="text"
              value={text}
              maxLength={MAX_LEN}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Tap to send bullet comments"
              className="h-10 min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-zinc-600"
            />
            <span
              className={`tabular-nums text-[11px] ${
                left <= 10 ? "text-amber-400" : "text-zinc-600"
              }`}
            >
              {left}
            </span>
            <button
              type="button"
              disabled={pending || !text.trim()}
              onClick={send}
              className="inline-flex h-8 items-center gap-1 rounded-full bg-zinc-100 px-3 text-[12px] font-semibold text-[#09090b] transition hover:bg-white disabled:opacity-40"
            >
              <Send size={12} />
              Send
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSentiment("bullish")}
              className={`inline-flex h-10 items-center gap-1 rounded-full border px-3.5 text-[12px] font-semibold transition ${
                sentiment === "bullish"
                  ? "border-emerald-500/55 bg-emerald-500/20 text-emerald-300"
                  : "border-white/[0.1] text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <ArrowUp size={14} />
              Bullish
            </button>
            <button
              type="button"
              onClick={() => setSentiment("bearish")}
              className={`inline-flex h-10 items-center gap-1 rounded-full border px-3.5 text-[12px] font-semibold transition ${
                sentiment === "bearish"
                  ? "border-rose-500/55 bg-rose-500/20 text-rose-300"
                  : "border-white/[0.1] text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <ArrowDown size={14} />
              Bearish
            </button>
          </div>
        </div>
        {err && <p className="mt-1.5 px-1 text-[11px] text-rose-400">{err}</p>}
      </div>
    </>
  );
}
