"use client";

import { useState, useRef, useEffect, useMemo, FormEvent } from "react";
import QuantLogs from "./QuantLogs";
import SignalForecast from "./SignalForecast";
import {
  useSignalEvents,
  alarmRemainingMs,
  type SignalAlarm,
} from "@/lib/useSignalEvents";
import {
  ensureAiAnalysis,
  type AiAnalysisRecord,
  type AiTradingAnalysis,
} from "@/lib/ai";
import {
  fetchActiveSignalByResolution,
  type AutotradeSignal,
  type SignalResolution,
} from "@/lib/signals";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
};

type AnalysisContext =
  | {
      kind: "alarm";
      key: string;
      resolution: string;
      signalType: string;
      price: number;
      candleTime: string;
    }
  | {
      kind: "signal";
      key: string;
      resolution: string;
      signalType: string;
      price: number | null;
      signalId: number;
      entryPrice: number | null;
    };

export default function AIChatSidebar() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "سلام! من دستیار هوش مصنوعی Auto Trade هستم. چطور می‌تونم کمکتون کنم؟",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { alarms } = useSignalEvents();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    setTimeout(() => {
      const aiMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: getAIResponse(userMessage.content),
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, aiMessage]);
      setIsLoading(false);
      inputRef.current?.focus();
    }, 1000);
  };

  return (
    <aside className="order-3 flex flex-col overflow-hidden bg-surface shadow-sm sm:w-80 lg:w-96">
      {/* Live HA alarms from Redis/WS */}
      <div className="shrink-0 space-y-2 border-b border-border-subtle px-3 py-2.5">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
            Trade alarms
          </span>
          <span
            className={`text-[9px] tabular-nums ${
              alarms.length > 0 ? "font-bold text-amber-400" : "text-muted"
            }`}
          >
            {alarms.length > 0 ? `${alarms.length} active` : "none"}
          </span>
        </div>

        {alarms.length === 0 ? (
          <p className="rounded-md border border-border-subtle/60 bg-surface-sunken/50 px-2.5 py-2 text-[10px] text-muted">
            No forming HA reversal right now. Alarms appear when live HA color
            differs from the last closed candle.
          </p>
        ) : (
          <div className="space-y-2">
            {alarms.map((alarm) => (
              <AlarmCard
                key={`${alarm.resolution}-${alarm.candleTime}-${alarm.signalType}`}
                alarm={alarm}
              />
            ))}
          </div>
        )}
      </div>

      {/* Shared OpenRouter analysis — score + price target */}
      <AiSignalAnalysisPanel alarms={alarms} />

      <div className="min-h-0 flex-1 overflow-hidden">
        <QuantLogs />
      </div>

      <SignalForecast />

      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500 text-white">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M12 2a7 7 0 0 1 7 7c0 2.4-1.2 4.5-3 5.7V17a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-2.3C6.2 13.5 5 11.4 5 9a7 7 0 0 1 7-7z" />
            <path d="M9 21h6" />
            <path d="M10 17v4" />
            <path d="M14 17v4" />
            <circle cx="12" cy="9" r="2" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            چت با هوش مصنوعی
          </h2>
          <p className="text-xs text-muted">دستیار معاملاتی</p>
        </div>
        <span
          className="mr-auto flex h-2 w-2 rounded-full bg-green-500"
          title="آنلاین"
        />
      </div>

      <div className="max-h-40 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-start" : "justify-end"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "rounded-br-md bg-brand-500 text-white"
                  : "rounded-bl-md bg-surface-sunken text-foreground"
              }`}
              dir="rtl"
            >
              {msg.content}
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-end">
            <div className="rounded-2xl rounded-bl-md bg-surface-sunken px-4 py-3">
              <div className="flex gap-1.5">
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:0ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:150ms]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-border px-3 py-2.5"
      >
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="سوال بپرسید…"
            className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface-sunken px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted focus:border-brand-500/40"
            dir="rtl"
          />
          <button
            type="submit"
            disabled={isLoading || !input.trim()}
            className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
          >
            ارسال
          </button>
        </div>
      </form>
    </aside>
  );
}

/* ─── AI Signal Analysis Panel ─────────────────────────────────────────── */

function pickAlarm(alarms: SignalAlarm[]): SignalAlarm | null {
  if (alarms.length === 0) return null;
  const order = ["5", "30", "1"];
  const sorted = [...alarms].sort(
    (a, b) => order.indexOf(a.resolution) - order.indexOf(b.resolution),
  );
  return sorted[0] ?? null;
}

function AiSignalAnalysisPanel({ alarms }: { alarms: SignalAlarm[] }) {
  const [ctx, setCtx] = useState<AnalysisContext | null>(null);
  const [record, setRecord] = useState<AiAnalysisRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, AiAnalysisRecord>>(new Map());
  const inflightRef = useRef<string | null>(null);

  const alarm = useMemo(() => pickAlarm(alarms), [alarms]);

  // Resolve context: prefer alarm, else ACTIVE signal
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (alarm) {
        const next: AnalysisContext = {
          kind: "alarm",
          key: `alarm:${alarm.resolution}:${alarm.candleTime}`,
          resolution: alarm.resolution,
          signalType: alarm.signalType,
          price: alarm.price,
          candleTime: alarm.candleTime,
        };
        if (!cancelled) setCtx(next);
        return;
      }

      const order: SignalResolution[] = ["5", "30", "1"];
      for (const res of order) {
        const sig = await fetchActiveSignalByResolution(res);
        if (cancelled) return;
        if (sig) {
          setCtx(contextFromSignal(sig));
          return;
        }
      }
      if (!cancelled) setCtx(null);
    })();

    return () => {
      cancelled = true;
    };
  }, [alarm]);

  // Ensure analysis for current context
  useEffect(() => {
    if (!ctx) {
      setRecord(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cached = cacheRef.current.get(ctx.key);
    if (cached) {
      setRecord(cached);
      setError(null);
      setLoading(false);
      return;
    }

    if (inflightRef.current === ctx.key) return;

    let cancelled = false;
    inflightRef.current = ctx.key;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const result = await ensureAiAnalysis(
          ctx.kind === "alarm"
            ? {
                resolution: ctx.resolution,
                candleTime: ctx.candleTime,
                signalType: ctx.signalType,
                price: ctx.price,
              }
            : {
                resolution: ctx.resolution,
                signalId: ctx.signalId,
                signalType: ctx.signalType,
                price: ctx.price ?? ctx.entryPrice ?? undefined,
              },
        );
        if (cancelled) return;
        cacheRef.current.set(ctx.key, result);
        setRecord(result);
      } catch (err: unknown) {
        if (cancelled) return;
        const status = (err as { response?: { status?: number; data?: { message?: string } } })
          ?.response?.status;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ??
          (err as Error)?.message ??
          "AI analysis failed";
        if (status === 503 || String(msg).includes("OPENROUTER_API_KEY")) {
          setError("OpenRouter not configured");
        } else {
          setError(String(msg));
        }
        setRecord(null);
      } finally {
        if (!cancelled) {
          setLoading(false);
          if (inflightRef.current === ctx.key) inflightRef.current = null;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ctx]);

  const analysis = record?.analysis ?? null;

  return (
    <div className="shrink-0 space-y-2 border-b border-border-subtle px-3 py-2.5">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
          AI Signal Analysis
        </span>
        {ctx && (
          <span className="text-[9px] text-muted">
            {ctx.kind === "alarm" ? "alarm" : "active"} · {ctx.resolution}m
          </span>
        )}
      </div>

      {!ctx && !loading && (
        <p className="rounded-md border border-border-subtle/60 bg-surface-sunken/50 px-2.5 py-2 text-[10px] text-muted">
          No alarm or ACTIVE signal to analyze.
        </p>
      )}

      {loading && (
        <div className="rounded-lg border border-brand-500/20 bg-brand-500/5 px-3 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand-500" />
            <span className="text-[11px] font-medium text-brand-500">
              Analyzing with OpenRouter…
            </span>
          </div>
        </div>
      )}

      {error && !loading && (
        <div className="rounded-lg border border-loss-500/25 bg-loss-500/10 px-3 py-2 text-[10px] text-loss-500">
          {error}
        </div>
      )}

      {analysis && ctx && !loading && (
        <AnalysisCard ctx={ctx} analysis={analysis} model={record?.model} />
      )}
    </div>
  );
}

function contextFromSignal(sig: AutotradeSignal): AnalysisContext {
  return {
    kind: "signal",
    key: `signal:${sig.id}`,
    resolution: sig.resolution,
    signalType: sig.signalType,
    price: sig.entryPrice != null ? Number(sig.entryPrice) : null,
    signalId: sig.id,
    entryPrice: sig.entryPrice != null ? Number(sig.entryPrice) : null,
  };
}

function AnalysisCard({
  ctx,
  analysis,
  model,
}: {
  ctx: AnalysisContext;
  analysis: AiTradingAnalysis;
  model?: string;
}) {
  const score = clampScore(analysis.signalScore ?? Math.round((analysis.confidence ?? 50) / 10));
  const isBuy =
    analysis.signal === "BUY" ||
    analysis.signal === "STRONG_BUY" ||
    ctx.signalType === "BUY";
  const refPrice =
    ctx.kind === "alarm"
      ? ctx.price
      : ctx.entryPrice ?? ctx.price;
  const target = analysis.priceTarget;

  return (
    <div className="rounded-lg border border-border-subtle bg-surface-sunken/40 px-3 py-2.5">
      <div className="flex items-start gap-3">
        <div className="flex flex-col items-center">
          <span className="text-[9px] font-medium uppercase tracking-wider text-muted">
            Score
          </span>
          <span
            className={`text-2xl font-black tabular-nums leading-none ${
              score >= 7
                ? "text-profit-500"
                : score <= 4
                  ? "text-loss-500"
                  : "text-amber-400"
            }`}
          >
            {score}
            <span className="text-sm font-semibold text-muted">/10</span>
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                isBuy
                  ? "bg-profit-500/15 text-profit-500"
                  : "bg-loss-500/15 text-loss-500"
              }`}
            >
              {analysis.signal}
            </span>
            <span className="rounded bg-brand-500/10 px-1.5 py-0.5 text-[10px] font-bold text-brand-500">
              {ctx.resolution}m
            </span>
            <span className="text-[9px] text-muted">
              conf {analysis.confidence}%
            </span>
          </div>

          <div className="text-[11px] tabular-nums text-foreground">
            <span className="text-muted">Target </span>
            <span className="font-bold">
              {target != null
                ? `$${Number(target).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`
                : "—"}
            </span>
            {refPrice != null && (
              <span className="ml-1.5 text-[10px] text-muted">
                from $
                {Number(refPrice).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}
              </span>
            )}
          </div>

          {analysis.expectedMove && (
            <p className="text-[10px] text-muted">
              Move: {analysis.expectedMove}
            </p>
          )}
        </div>
      </div>

      {analysis.reasoning && (
        <p className="mt-2 line-clamp-3 text-[10px] leading-relaxed text-foreground/80">
          {analysis.reasoning}
        </p>
      )}

      {model && (
        <p className="mt-1.5 text-[9px] text-muted/70 truncate">{model}</p>
      )}
    </div>
  );
}

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(10, Math.round(n)));
}

function AlarmCard({ alarm }: { alarm: SignalAlarm }) {
  const [, setTick] = useState(0);
  const isBuy = alarm.signalType === "BUY";

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [alarm.candleTime, alarm.resolution]);

  const remaining = alarmRemainingMs(alarm);
  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  const from = isBuy ? "RED" : "GREEN";
  const to = isBuy ? "GREEN" : "RED";
  const closing = remaining <= 0;

  return (
    <div className="animate-pulse rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 shadow-[0_0_12px_rgba(245,158,11,0.15)]">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
        <span className="text-[11px] font-bold text-amber-400">
          ALARM {alarm.resolution}m
        </span>
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[9px] font-bold ${
            isBuy
              ? "bg-profit-500/20 text-profit-500"
              : "bg-loss-500/20 text-loss-500"
          }`}
        >
          → {alarm.signalType}
        </span>
      </div>
      <p className="mt-1 text-[10px] font-medium text-amber-300/90">
        HA {from} → {to} ·{" "}
        {closing
          ? "candle closing…"
          : `closes in ${mins}:${secs.toString().padStart(2, "0")}`}
      </p>
      <p className="text-[10px] text-amber-300/60">
        Forming only — trade after close · $
        {Number(alarm.price).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </p>
    </div>
  );
}

function getAIResponse(input: string): string {
  const lower = input.toLowerCase();
  if (lower.includes("قیمت") || lower.includes("price"))
    return "قیمت فعلی BTC/USDT در حال حاضر در محدوده‌ای نوسان می‌کنه. برای اطلاعات دقیق‌تر، نمودار سمت چپ رو بررسی کنید.";
  if (lower.includes("خرید") || lower.includes("buy"))
    return "پیشنهاد می‌کنم قبل از خرید، سیگنال‌های فعال رو بررسی کنید و از مدیریت سرمایه مناسب استفاده کنید.";
  if (lower.includes("فروش") || lower.includes("sell"))
    return "برای فروش، بهتره اول حد سود و حد ضرر خودتون رو مشخص کنید. می‌تونید از پنل معاملاتی استفاده کنید.";
  return "متوجه شدم. لطفاً سوال خودتون رو دقیق‌تر مطرح کنید تا بتونم بهتر کمکتون کنم.";
}
