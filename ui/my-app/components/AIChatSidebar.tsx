"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useSignalEvents, type SignalAlarm } from "@/lib/useSignalEvents";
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

export default function AIChatSidebar({
  embedded = false,
}: {
  /** When true, fills parent (drawer / sheet) without fixed sidebar width */
  embedded?: boolean;
}) {
  const { alarms } = useSignalEvents();

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 flex-col overflow-hidden"
          : "order-3 flex flex-col overflow-hidden bg-surface shadow-sm sm:w-80 lg:w-96"
      }
    >
      <AiSignalAnalysisPanel alarms={alarms} compact={embedded} />
    </aside>
  );
}

function pickAlarm(alarms: SignalAlarm[]): SignalAlarm | null {
  if (alarms.length === 0) return null;
  // Product TF first (30m), then legacy TFs if present
  const order = ["30", "5", "1"];
  const sorted = [...alarms].sort(
    (a, b) => order.indexOf(a.resolution) - order.indexOf(b.resolution),
  );
  return sorted[0] ?? null;
}

function AiSignalAnalysisPanel({
  alarms,
  compact = false,
}: {
  alarms: SignalAlarm[];
  compact?: boolean;
}) {
  const [ctx, setCtx] = useState<AnalysisContext | null>(null);
  const [record, setRecord] = useState<AiAnalysisRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, AiAnalysisRecord>>(new Map());
  const inflightRef = useRef<string | null>(null);

  const alarm = useMemo(() => pickAlarm(alarms), [alarms]);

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

      const order: SignalResolution[] = ["30", "5", "1"];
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

  useEffect(() => {
    if (!ctx) {
      setRecord(null);
      setError(null);
      setLoading(false);
      return;
    }

    const cached = cacheRef.current.get(ctx.key);
    if (cached?.analysis) {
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
    setRecord(null);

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
        if (result.analysis) {
          cacheRef.current.set(ctx.key, result);
          setRecord(result);
          setError(null);
        } else {
          setRecord(result);
          setError(
            result.error ||
              "AI returned no structured analysis. Try again in a moment.",
          );
        }
      } catch (err: unknown) {
        if (cancelled) return;
        const status = (
          err as { response?: { status?: number; data?: { message?: string } } }
        )?.response?.status;
        const msg =
          (err as { response?: { data?: { message?: string } } })?.response?.data
            ?.message ??
          (err as Error)?.message ??
          "AI analysis failed";
        if (
          status === 503 ||
          String(msg).includes("OPENROUTER_API_KEY") ||
          String(msg).includes("DEEPSEEK_API_KEY") ||
          String(msg).includes("AI API key")
        ) {
          setError("AI not configured — set DEEPSEEK_API_KEY on the server");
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
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-thin p-3 sm:p-4">
      {!compact && (
        <header className="space-y-0.5">
          <h2 className="text-sm font-semibold text-foreground">
            AI Signal Analysis
          </h2>
          <p className="text-[11px] text-muted">
            Shared OpenRouter score &amp; price target
            {ctx
              ? ` · ${ctx.kind === "alarm" ? "alarm" : "active"} ${ctx.resolution}m`
              : ""}
          </p>
        </header>
      )}
      {compact && ctx && (
        <p className="text-[11px] text-muted">
          {ctx.kind === "alarm" ? "Alarm" : "Active"} · {ctx.resolution}m
        </p>
      )}

      {!ctx && !loading && (
        <p className="rounded-lg border border-border-subtle bg-surface-sunken/50 px-3 py-3 text-[11px] text-muted">
          No alarm or ACTIVE signal to analyze.
        </p>
      )}

      {loading && (
        <div className="rounded-lg border border-brand-500/20 bg-brand-500/5 px-3 py-4">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-brand-500" />
            <span className="text-[12px] font-medium text-brand-500">
              Analyzing with DeepSeek…
            </span>
          </div>
        </div>
      )}

      {error && !loading && (
        <div className="rounded-lg border border-loss-500/25 bg-loss-500/10 px-3 py-2.5 text-[11px] text-loss-500">
          {error}
        </div>
      )}

      {analysis && ctx && !loading && (
        <AnalysisCard ctx={ctx} analysis={analysis} model={record?.model} />
      )}

      {!loading && !error && ctx && !analysis && (
        <p className="rounded-lg border border-border-subtle bg-surface-sunken/50 px-3 py-3 text-[11px] text-muted">
          Analysis finished but returned empty. Open AI again to retry.
        </p>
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
  const score = clampScore(
    analysis.signalScore ?? Math.round((analysis.confidence ?? 50) / 10),
  );
  const isBuy =
    analysis.signal === "BUY" ||
    analysis.signal === "STRONG_BUY" ||
    ctx.signalType === "BUY";
  const refPrice =
    ctx.kind === "alarm" ? ctx.price : (ctx.entryPrice ?? ctx.price);
  const target = analysis.priceTarget;

  return (
    <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-sunken/40 p-4">
      <div className="flex items-start gap-4">
        <div className="flex flex-col items-center">
          <span className="text-[9px] font-medium uppercase tracking-wider text-muted">
            Score
          </span>
          <span
            className={`text-3xl font-black tabular-nums leading-none ${
              score >= 7
                ? "text-profit-500"
                : score <= 4
                  ? "text-loss-500"
                  : "text-amber-400"
            }`}
          >
            {score}
            <span className="text-base font-semibold text-muted">/10</span>
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                isBuy
                  ? "bg-profit-500/15 text-profit-500"
                  : "bg-loss-500/15 text-loss-500"
              }`}
            >
              {analysis.signal}
            </span>
            <span className="rounded bg-brand-500/10 px-2 py-0.5 text-[11px] font-bold text-brand-500">
              {ctx.resolution}m
            </span>
            <span className="text-[10px] text-muted">
              conf {analysis.confidence}%
            </span>
          </div>

          <div className="text-[13px] tabular-nums text-foreground">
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
              <span className="ml-1.5 text-[11px] text-muted">
                from $
                {Number(refPrice).toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}
              </span>
            )}
          </div>

          {analysis.expectedMove && (
            <p className="text-[11px] text-muted">
              Move: {analysis.expectedMove}
            </p>
          )}
        </div>
      </div>

      {analysis.reasoning && (
        <p className="text-[12px] leading-relaxed text-foreground/85">
          {analysis.reasoning}
        </p>
      )}

      {analysis.keyFactors?.length > 0 && (
        <ul className="space-y-1 border-t border-border-subtle/60 pt-2">
          {analysis.keyFactors.slice(0, 4).map((f) => (
            <li key={f} className="text-[11px] text-muted">
              · {f}
            </li>
          ))}
        </ul>
      )}

      {model && (
        <p className="truncate text-[9px] text-muted/70">{model}</p>
      )}
    </div>
  );
}

function clampScore(n: number): number {
  if (!Number.isFinite(n)) return 5;
  return Math.max(1, Math.min(10, Math.round(n)));
}
