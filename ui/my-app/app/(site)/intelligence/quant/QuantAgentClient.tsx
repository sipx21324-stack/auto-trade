"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import {
  deployLeanDemo,
  runQuantAgent,
  type QuantAgentResult,
} from "@/lib/lean-ai";
import { useLanguage } from "@/lib/i18n/context";

type StepId = "market" | "build" | "backtest" | "optimize" | "report";
type StepState = "pending" | "active" | "done";

const PROMPT_CHIPS_FA = [
  "یه استراتژی اسکالپ BTC با ریسک کم بساز",
  "استراتژی ایچیموکو برای بیت‌کوین",
  "روند ETH با EMA کراس و حد ضرر سخت",
  "MACD برای BTC تایم‌فریم ۱ ساعته",
];

const PROMPT_CHIPS_EN = [
  "Low-risk BTC scalp strategy",
  "Ichimoku strategy for Bitcoin",
  "ETH trend with EMA cross + tight stop",
  "MACD on BTC 1h",
];

export default function QuantAgentClient() {
  const { lang } = useLanguage();
  const fa = lang === "fa" || lang === "ar";
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<QuantAgentResult | null>(null);
  const [deployMsg, setDeployMsg] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLogic, setShowLogic] = useState(false);
  const [stepIndex, setStepIndex] = useState(-1);

  const steps = useMemo(
    () =>
      fa
        ? [
            { id: "market" as StepId, label: "تحلیل بازار" },
            { id: "build" as StepId, label: "ساخت استراتژی (AI)" },
            { id: "backtest" as StepId, label: "بک‌تست Lean" },
            { id: "optimize" as StepId, label: "بهینه‌سازی" },
            { id: "report" as StepId, label: "گزارش قابل‌فهم" },
          ]
        : [
            { id: "market" as StepId, label: "Market scan" },
            { id: "build" as StepId, label: "Build strategy (AI)" },
            { id: "backtest" as StepId, label: "Lean backtest" },
            { id: "optimize" as StepId, label: "Optimize" },
            { id: "report" as StepId, label: "Human report" },
          ],
    [fa],
  );

  useEffect(() => {
    if (!busy) return;
    setStepIndex(0);
    const timers = [700, 1600, 2800, 4200].map((ms, i) =>
      window.setTimeout(() => setStepIndex(i + 1), ms),
    );
    return () => timers.forEach(clearTimeout);
  }, [busy]);

  function stepState(i: number): StepState {
    if (!busy && result) return "done";
    if (!busy) return "pending";
    if (i < stepIndex) return "done";
    if (i === stepIndex) return "active";
    return "pending";
  }

  async function generate(overridePrompt?: string) {
    const text = (overridePrompt ?? prompt).trim();
    if (!text || busy) return;
    if (overridePrompt) setPrompt(overridePrompt);
    setBusy(true);
    setErr(null);
    setDeployMsg(null);
    setResult(null);
    setShowAdvanced(false);
    setShowLogic(false);
    try {
      const data = await runQuantAgent({
        prompt: text,
        symbol: detectSymbol(text),
        deployDemo: false,
        locale: fa ? "fa" : "en",
      });
      setResult(data);
      setStepIndex(steps.length);
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : fa
            ? "ساخت استراتژی ناموفق بود"
            : "Strategy build failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function deploy() {
    if (!result?.runId || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const d = await deployLeanDemo({ runId: result.runId });
      setDeployMsg(
        d.ok
          ? fa
            ? `روی حساب دمو اجرا شد — پوزیشن #${d.positionId}`
            : `Deployed to demo — position #${d.positionId}`
          : d.detail || (fa ? "دیپلوی ناموفق" : "Deploy failed"),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Deploy failed");
    } finally {
      setBusy(false);
    }
  }

  async function improve() {
    const base = prompt.trim() || result?.prompt || "";
    const next = fa
      ? `${base}\n\nنسخه بهتر با ریسک کمتر و فیلتر حجم.`
      : `${base}\n\nImprove with lower risk and a volume filter.`;
    await generate(next);
  }

  const verdict = result ? deriveVerdict(result, fa) : null;
  const chips = fa ? PROMPT_CHIPS_FA : PROMPT_CHIPS_EN;

  return (
    <IntelligenceShell
      title={fa ? "آزمایشگاه استراتژی" : "Strategy Lab"}
      subtitle={
        fa
          ? "AI استراتژی می‌سازد · Lean بک‌تست واقعی می‌گیرد · تو فقط تصمیم بگیر ارزش اجرا دارد یا نه"
          : "AI designs the strategy · Lean runs the real backtest · You decide if it’s worth trading"
      }
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/marketplace"
            className="rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5"
          >
            {fa ? "مارکت‌پلیس" : "Marketplace"}
          </Link>
          <span className="hidden items-center rounded-xl border border-white/5 px-3 py-2 text-[11px] text-zinc-600 sm:inline-flex">
            {fa ? "AI Copilot = چت بازار" : "AI Copilot = market chat"}
          </span>
        </div>
      }
    >
      {/* Hero prompt — ChatGPT style */}
      {!result && !busy ? (
        <section className="mx-auto max-w-2xl">
          <div className="rounded-[28px] border border-white/[0.08] bg-gradient-to-b from-[#12141a] to-[#0c0c0e] p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-500/15 text-lg ring-1 ring-emerald-400/25">
                🤖
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400/90">
                  Strategy Lab
                </p>
                <h2 className="text-xl font-semibold text-white sm:text-2xl">
                  {fa ? "چه استراتژی‌ای می‌خواهی؟" : "What strategy do you want?"}
                </h2>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-zinc-500">
              {fa
                ? "مثل چت بنویس. مغز = AI · موتور محاسبه = Lean (بک‌تست واقعی روی کندل‌ها)."
                : "Write like chat. Brain = AI · Compute engine = Lean (real candle backtest)."}
            </p>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder={
                fa
                  ? "مثلاً: یه استراتژی برای بیت‌کوین بساز که ریسکش کم باشه…"
                  : "e.g. Build a low-risk Bitcoin strategy…"
              }
              className="mt-5 w-full resize-none rounded-2xl border border-white/10 bg-black/35 px-4 py-3.5 text-[15px] leading-relaxed text-white outline-none placeholder:text-zinc-600 focus:border-emerald-500/40"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void generate();
                }
              }}
            />

            <div className="mt-3 flex flex-wrap gap-2">
              {chips.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPrompt(c)}
                  className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
                >
                  {c}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={!prompt.trim()}
              onClick={() => void generate()}
              className="mt-5 w-full rounded-2xl bg-emerald-500 py-3.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-40"
            >
              {fa ? "بساز و بک‌تست بگیر" : "Generate & backtest"}
            </button>
          </div>
        </section>
      ) : null}

      {/* Working pipeline */}
      {busy ? (
        <section className="mx-auto max-w-lg rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-6">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            {fa ? "AI در حال کار است" : "AI is working"}
          </p>
          <ul className="mt-5 space-y-3">
            {steps.map((s, i) => {
              const st = stepState(i);
              return (
                <li key={s.id} className="flex items-center gap-3 text-sm">
                  <span
                    className={`grid h-6 w-6 place-items-center rounded-full text-xs ${
                      st === "done"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : st === "active"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-white/5 text-zinc-600"
                    }`}
                  >
                    {st === "done" ? "✓" : st === "active" ? "⟳" : "·"}
                  </span>
                  <span
                    className={
                      st === "pending" ? "text-zinc-600" : "text-zinc-200"
                    }
                  >
                    {s.label}
                    {st === "active" ? (fa ? "…" : "…") : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-6 text-center text-[12px] leading-relaxed text-zinc-600">
            {fa
              ? "Lean فقط محاسبه می‌کند — قضاوت نهایی را AI از روی اعداد واقعی می‌نویسد."
              : "Lean only computes — AI judges from real numbers, not imagination."}
          </p>
        </section>
      ) : null}

      {err ? (
        <p className="mx-auto mt-4 max-w-2xl text-center text-sm text-rose-400">
          {err}
        </p>
      ) : null}

      {/* Result product card */}
      {result && verdict && !busy ? (
        <div className="mx-auto max-w-3xl space-y-5">
          <article className="overflow-hidden rounded-[28px] border border-white/[0.08] bg-[#0c0c0e]">
            <div className="border-b border-white/[0.06] bg-gradient-to-br from-emerald-500/[0.08] to-transparent px-5 py-5 sm:px-7 sm:py-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-zinc-500">
                    {verdict.symbolLabel}
                  </p>
                  <h3 className="mt-1 text-xl font-semibold text-white sm:text-2xl">
                    {verdict.title}
                  </h3>
                  <p className="mt-2 text-amber-300/90 tracking-widest">
                    {"★".repeat(verdict.stars)}
                    {"☆".repeat(5 - verdict.stars)}
                  </p>
                </div>
                <VerdictBadge ok={verdict.worthIt} fa={fa} />
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                <Stat
                  label={fa ? "اطمینان" : "Confidence"}
                  value={`${verdict.confidence}%`}
                />
                <Stat
                  label={fa ? "بازده تاریخی" : "Expected return"}
                  value={`${verdict.returnPct > 0 ? "+" : ""}${verdict.returnPct.toFixed(1)}%`}
                  tone={verdict.returnPct >= 0 ? "good" : "bad"}
                />
                <Stat
                  label={fa ? "ریسک" : "Risk"}
                  value={verdict.riskLabel}
                  tone={
                    verdict.risk === "low"
                      ? "good"
                      : verdict.risk === "high"
                        ? "bad"
                        : "mid"
                  }
                />
              </div>

              <div className="mt-6 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void deploy()}
                  className="flex-1 rounded-2xl bg-emerald-500 py-3 text-sm font-semibold text-black hover:bg-emerald-400"
                >
                  {fa ? "اجرا روی دمو" : "Deploy Demo"}
                </button>
                <button
                  type="button"
                  onClick={() => void improve()}
                  className="flex-1 rounded-2xl border border-white/15 py-3 text-sm text-zinc-200 hover:bg-white/[0.04]"
                >
                  {fa ? "بهترش کن" : "Improve strategy"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLogic((v) => !v)}
                  className="rounded-2xl border border-white/10 px-4 py-3 text-sm text-zinc-400 hover:bg-white/[0.04]"
                >
                  {fa ? "منطق Lean" : "View logic"}
                </button>
              </div>
              {deployMsg ? (
                <p className="mt-3 text-sm text-emerald-400">{deployMsg}</p>
              ) : null}
            </div>

            {/* Equity curve */}
            <div className="px-5 py-5 sm:px-7">
              <div className="flex items-end justify-between gap-2">
                <h4 className="text-sm font-medium text-white">
                  {fa ? "منحنی سود (Lean)" : "Profit curve (Lean)"}
                </h4>
                <p className="text-[11px] text-zinc-500">
                  {fa ? "از بک‌تست واقعی — نه حدس AI" : "From real backtest — not AI guesswork"}
                </p>
              </div>
              <EquityChart
                points={result.equityCurve ?? []}
                positive={verdict.returnPct >= 0}
              />
            </div>

            {/* Human AI summary */}
            <div className="border-t border-white/[0.06] px-5 py-5 sm:px-7">
              <h4 className="text-sm font-medium text-white">
                {fa ? "خلاصه AI" : "AI Summary"}
              </h4>
              <p className="mt-2 text-[14px] leading-relaxed text-zinc-300 whitespace-pre-wrap">
                {result.report}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                <Mini
                  label={fa ? "بازده" : "Return"}
                  value={`${verdict.returnPct > 0 ? "+" : ""}${verdict.returnPct.toFixed(1)}%`}
                />
                <Mini
                  label={fa ? "حداکثر افت" : "Max drawdown"}
                  value={`${verdict.maxDd.toFixed(1)}%`}
                />
                <Mini
                  label={fa ? "ریسک" : "Risk"}
                  value={verdict.riskLabel}
                />
              </div>
            </div>

            {showLogic ? (
              <div className="border-t border-white/[0.06] px-5 py-4 sm:px-7">
                <p className="text-[11px] text-zinc-500">
                  {fa
                    ? "قوانین قابل‌اجرا برای موتور Lean (محاسبه، نه چت)"
                    : "Executable rules for the Lean engine (compute, not chat)"}
                </p>
                <pre className="mt-2 overflow-x-auto rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-emerald-200/85">
                  {result.leanLogic || JSON.stringify(result.spec, null, 2)}
                </pre>
              </div>
            ) : null}

            <div className="border-t border-white/[0.06] px-5 py-4 sm:px-7">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="text-sm text-zinc-400 hover:text-zinc-200"
              >
                {showAdvanced
                  ? fa
                    ? "بستن متریک‌های پیشرفته ▲"
                    : "Hide advanced metrics ▲"
                  : fa
                    ? "متریک‌های پیشرفته ▼"
                    : "Advanced metrics ▼"}
              </button>
              {showAdvanced ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Adv
                    label="Sharpe"
                    value={String(result.backtestMetrics?.sharpeApprox ?? "—")}
                  />
                  <Adv
                    label="Win rate"
                    value={`${Number(result.backtestMetrics?.winRate ?? 0).toFixed(1)}%`}
                  />
                  <Adv
                    label="Profit factor"
                    value={String(result.backtestMetrics?.profitFactor ?? "—")}
                  />
                  <Adv
                    label="Monte Carlo p50"
                    value={String(result.monteCarlo?.p50 ?? "—")}
                  />
                  <Adv
                    label="MC Prob profit"
                    value={`${result.monteCarlo?.probProfit ?? "—"}%`}
                  />
                  <Adv
                    label="Walk-forward"
                    value={result.walkForward?.robustness ?? "—"}
                  />
                  <Adv
                    label="Trades"
                    value={String(result.backtestMetrics?.trades ?? 0)}
                  />
                  <Adv
                    label="Expectancy"
                    value={
                      result.backtestMetrics?.expectancyPct != null
                        ? `${Number(result.backtestMetrics.expectancyPct).toFixed(2)}%`
                        : "—"
                    }
                  />
                  <Adv
                    label="Opt score"
                    value={Number(result.optimization?.bestScore ?? 0).toFixed(1)}
                  />
                </div>
              ) : null}
            </div>
          </article>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setPrompt("");
                setDeployMsg(null);
              }}
              className="rounded-xl border border-white/10 px-3 py-2 text-zinc-300 hover:bg-white/[0.04]"
            >
              {fa ? "استراتژی جدید" : "New strategy"}
            </button>
            {result.runId ? (
              <Link
                href={`/marketplace?publish=${result.runId}`}
                className="text-emerald-400 hover:underline"
              >
                {fa ? "انتشار در مارکت‌پلیس →" : "Publish to marketplace →"}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </IntelligenceShell>
  );
}

function detectSymbol(prompt: string): string {
  const p = prompt.toLowerCase();
  if (/eth|اتریوم/.test(p)) return "eth_usdt";
  if (/sol|سولانا/.test(p)) return "sol_usdt";
  return "btc_usdt";
}

function deriveVerdict(result: QuantAgentResult, fa: boolean) {
  const pnl = Number(result.backtestMetrics?.totalPnlPct ?? 0);
  const dd = Number(result.backtestMetrics?.maxDrawdownPct ?? 0);
  const score = Number(result.review?.score ?? 5);
  const opt = Number(result.optimization?.bestScore ?? 40);
  const confidence = Math.max(
    35,
    Math.min(96, Math.round(score * 8 + Math.max(0, opt - 30) * 0.4)),
  );
  const stars = Math.max(1, Math.min(5, Math.round(confidence / 20)));
  const risk: "low" | "medium" | "high" =
    dd >= 20 || (result.spec?.leverage ?? 1) >= 10
      ? "high"
      : dd >= 10
        ? "medium"
        : "low";
  const verdict = result.review?.verdict;
  const worthIt =
    verdict === "deploy_demo" ||
    (pnl > 0 && risk !== "high" && confidence >= 60);
  const base = (result.spec?.symbol || "btc_usdt")
    .replace(/_usdt$/i, "")
    .toUpperCase();
  const ind = result.spec?.entry?.indicator || "strategy";
  const title =
    result.spec?.name ||
    `${base} ${ind.replace(/_/g, " ")}`;

  return {
    title,
    symbolLabel: base,
    confidence,
    stars,
    returnPct: pnl,
    maxDd: dd,
    risk,
    riskLabel:
      risk === "low"
        ? fa
          ? "کم"
          : "Low"
        : risk === "high"
          ? fa
            ? "بالا"
            : "High"
          : fa
            ? "متوسط"
            : "Medium",
    worthIt,
  };
}

function VerdictBadge({ ok, fa }: { ok: boolean; fa: boolean }) {
  return (
    <span
      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
        ok
          ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30"
          : "bg-amber-500/15 text-amber-200 ring-1 ring-amber-400/25"
      }`}
    >
      {ok
        ? fa
          ? "ارزش اجرا دارد"
          : "Worth trying"
        : fa
          ? "نیاز به بهبود"
          : "Needs improvement"}
    </span>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad" | "mid";
}) {
  const color =
    tone === "good"
      ? "text-emerald-300"
      : tone === "bad"
        ? "text-rose-300"
        : tone === "mid"
          ? "text-amber-200"
          : "text-white";
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-black/25 px-3 py-3 text-center">
      <div className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div className={`mt-1 text-lg font-semibold ${color}`}>{value}</div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/[0.03] px-2 py-2">
      <div className="text-[10px] text-zinc-500">{label}</div>
      <div className="mt-0.5 font-medium text-zinc-200">{value}</div>
    </div>
  );
}

function Adv({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
      <div className="text-[10px] text-zinc-500">{label}</div>
      <div className="mt-0.5 text-sm text-white">{value}</div>
    </div>
  );
}

function EquityChart({
  points,
  positive,
}: {
  points: Array<{ t: string; equity: number }>;
  positive: boolean;
}) {
  const vals = points.map((p) => p.equity);
  if (vals.length < 2) {
    return (
      <div className="mt-4 flex h-40 items-center justify-center rounded-2xl bg-black/30 text-xs text-zinc-600">
        No equity series
      </div>
    );
  }
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(max - min, 1e-6);
  const w = 640;
  const h = 160;
  const pad = 8;
  const path = vals
    .map((v, i) => {
      const x = pad + (i / (vals.length - 1)) * (w - pad * 2);
      const y = pad + (1 - (v - min) / span) * (h - pad * 2);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const stroke = positive ? "#34d399" : "#fb7185";
  const fill = positive ? "rgba(52,211,153,0.12)" : "rgba(251,113,133,0.12)";
  const area = `${path} L${w - pad},${h - pad} L${pad},${h - pad} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="mt-4 h-44 w-full overflow-visible rounded-2xl bg-black/30"
      role="img"
      aria-label="Equity curve"
    >
      <path d={area} fill={fill} />
      <path d={path} fill="none" stroke={stroke} strokeWidth="2.25" />
    </svg>
  );
}
