"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Flame,
  Loader2,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import {
  armAiStrategy,
  chatAiStrategy,
  createAiStrategyInstance,
  fetchAiStrategyFeed,
  generateAiStrategy,
  type AiStrategyCard,
  type AiStrategyInstance,
  type AiStrategySpec,
} from "@/lib/ai-strategy";
import AiStrategyConfirmModal from "./AiStrategyConfirmModal";

export type StrategyApplyPayload = {
  side: "long" | "short";
  leverage: number;
  stopLossPct: number;
  takeProfitPct: number;
  name: string;
};

const CHIPS_EN = [
  "Event reaction: Trump / macro news → BTC ±0.5% in 5m",
  "MACD golden cross tactics on current pair",
  "Breakout + high volume long scalp",
];

const CHIPS_FA = [
  "واکنش رویدادی: خبر ماکرو → BTC ±۰.۵٪ در ۵ دقیقه",
  "تاکتیک تقاطع طلایی MACD روی جفت فعلی",
  "بریک‌اوت + حجم بالا اسکالپ لانگ",
];

type Props = {
  symbol: string;
  mark: number | null;
  accountId: number | null;
  balanceUsdt: number;
  lang?: string;
  onApply: (s: StrategyApplyPayload) => void;
  onSwitchToTrade: () => void;
  onArmed?: (inst: AiStrategyInstance) => void;
  labels: {
    popular: string;
    createNow: string;
    createStrategy: string;
    refresh: string;
    apply: string;
    insight: string;
    policy: string;
    wallet: string;
    deposit: string;
    lowBalance: string;
    loading: string;
  };
};

export default function DeskAiStrategy({
  symbol,
  mark,
  accountId,
  balanceUsdt,
  lang = "en",
  onApply,
  onSwitchToTrade,
  onArmed,
  labels,
}: Props) {
  const isFa = lang === "fa";
  const chips = isFa ? CHIPS_FA : CHIPS_EN;
  const [tab, setTab] = useState<"hot" | "roi" | "wr">("hot");
  const [cards, setCards] = useState<AiStrategyCard[]>([]);
  const [live, setLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [busyGen, setBusyGen] = useState(false);
  const [draft, setDraft] = useState<{
    name: string;
    explanation: string;
    spec: AiStrategySpec;
  } | null>(null);
  const [tp, setTp] = useState(10);
  const [sl, setSl] = useState(10);
  const [timezone, setTimezone] = useState("UTC+4");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [instanceId, setInstanceId] = useState<number | null>(null);
  const [importId, setImportId] = useState("");
  const [signalNews, setSignalNews] = useState(true);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(
    null,
  );

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await fetchAiStrategyFeed({ tab, symbol, limit: 20 });
      setCards(data.cards ?? []);
      setLive(data.live !== false);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "Feed unavailable");
    } finally {
      setLoading(false);
    }
  }, [tab, symbol]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!draft) return;
    setTp(Number(draft.spec.close?.tpRoiPct ?? 10));
    setSl(Number(draft.spec.close?.slRoiPct ?? 10));
  }, [draft]);

  async function runGenerate(text: string) {
    const p = text.trim();
    if (!p) return;
    setBusyGen(true);
    setErr(null);
    try {
      const data = await generateAiStrategy({
        prompt: p,
        symbol,
        lang: isFa ? "fa" : "en",
      });
      setDraft({
        name: data.name,
        explanation: data.explanation,
        spec: data.spec,
      });
      setSelectedTemplateId(null);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "Generate failed");
    } finally {
      setBusyGen(false);
    }
  }

  async function onChatSend() {
    if (!prompt.trim()) return;
    if (!draft) {
      await runGenerate(prompt);
      setPrompt("");
      return;
    }
    setBusyGen(true);
    try {
      const data = await chatAiStrategy({
        message: prompt,
        spec: draft.spec,
        lang: isFa ? "fa" : "en",
      });
      setDraft({
        name: draft.name,
        explanation: data.reply,
        spec: data.spec,
      });
      setPrompt("");
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "Chat failed");
    } finally {
      setBusyGen(false);
    }
  }

  function selectCard(c: AiStrategyCard) {
    if (!c.spec) {
      setErr(isFa ? "این کارت spec ندارد" : "Card has no runnable spec");
      return;
    }
    setDraft({
      name: c.name,
      explanation: c.summary || c.name,
      spec: { ...c.spec, symbol: c.symbol || symbol },
    });
    setSelectedTemplateId(typeof c.id === "number" ? c.id : null);
  }

  async function prepareConfirm() {
    if (!draft) return;
    if (accountId == null) {
      setErr(isFa ? "حساب فیوچرز را انتخاب کنید" : "Select a futures account");
      return;
    }
    setBusyGen(true);
    setErr(null);
    try {
      const inst = await createAiStrategyInstance({
        accountId,
        name: draft.name,
        symbol: draft.spec.symbol || symbol,
        templateId:
          selectedTemplateId != null &&
          cards.some((c) => c.id === selectedTemplateId)
            ? selectedTemplateId
            : undefined,
        spec: {
          ...draft.spec,
          close: { tpRoiPct: tp, slRoiPct: sl },
        },
        explanation: draft.explanation,
        tpRoiPct: tp,
        slRoiPct: sl,
        timezone,
        marginUsdt: Math.max(20, Math.min(balanceUsdt || 20, 20)),
      });
      setInstanceId(inst.id);
      setConfirmOpen(true);
      // also prefill ticket for manual path
      onApply({
        side: draft.spec.sideMode === "short" ? "short" : "long",
        leverage: draft.spec.leverage || 20,
        stopLossPct: sl / Math.max(1, draft.spec.leverage || 20),
        takeProfitPct: tp / Math.max(1, draft.spec.leverage || 20),
        name: draft.name,
      });
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "Create failed");
    } finally {
      setBusyGen(false);
    }
  }

  async function onConfirmRun(marginUsdt: number, agreed: boolean) {
    if (instanceId == null) return;
    const inst = await armAiStrategy(instanceId, {
      marginUsdt,
      tpRoiPct: tp,
      slRoiPct: sl,
      timezone,
      addOnRepeat: false,
      agreed,
    });
    setConfirmOpen(false);
    onArmed?.(inst);
  }

  async function onImport() {
    const id = Number(importId);
    if (!Number.isFinite(id) || id <= 0 || accountId == null) return;
    setBusyGen(true);
    try {
      const inst = await createAiStrategyInstance({
        accountId,
        templateId: id,
        symbol,
      });
      setDraft({
        name: inst.name,
        explanation: inst.explanation || inst.name,
        spec: inst.spec,
      });
      setInstanceId(inst.id);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "Import failed");
    } finally {
      setBusyGen(false);
    }
  }

  const feedTabs = useMemo(
    () =>
      [
        { id: "hot" as const, label: isFa ? "داغ" : "Hot" },
        { id: "roi" as const, label: isFa ? "۷ر ROI" : "7D ROI" },
        { id: "wr" as const, label: isFa ? "۷ر Win Rate" : "7D Win Rate" },
      ] as const,
    [isFa],
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0b0d]">
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left — assistant */}
        <div className="flex min-h-0 w-full flex-col border-b border-white/[0.06] lg:w-[46%] lg:border-b-0 lg:border-e">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-thin p-3">
            <div className="rounded-xl border border-sky-500/25 bg-gradient-to-br from-sky-500/10 via-[#121218] to-[#0c0c10] p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                <Sparkles size={13} className="text-sky-400" />
                CELORAX AI Strategy
                {!live ? (
                  <span className="rounded bg-amber-500/20 px-1.5 py-px text-[9px] font-bold text-amber-300">
                    LIVE OFF
                  </span>
                ) : (
                  <span className="rounded bg-brand-500/20 px-1.5 py-px text-[9px] font-bold text-brand-300">
                    LIVE
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                {isFa
                  ? "بر اساس ترجیحات و روند بازار استراتژی ساخته می‌شود — سپس Confirm و اجرا روی فیوچرز."
                  : "Strategies from your prompt and market trends — Confirm & run on live futures."}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={!draft || busyGen}
                  onClick={() => void prepareConfirm()}
                  className="rounded-md bg-sky-500 px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-40"
                >
                  {isFa ? "مشاهده استراتژی" : "View Strategy Now"}
                </button>
                <div className="flex items-center gap-1">
                  <input
                    value={importId}
                    onChange={(e) => setImportId(e.target.value)}
                    placeholder="ID"
                    className="h-8 w-14 rounded-md border border-white/[0.08] bg-black/30 px-2 font-mono text-[11px] text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void onImport()}
                    className="rounded-md border border-white/[0.1] px-2 py-1.5 text-[11px] font-semibold text-zinc-300"
                  >
                    {isFa ? "ایمپورت" : "Import"}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">
                {labels.popular}
              </p>
              <div className="flex flex-col gap-1.5">
                {chips.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => void runGenerate(c)}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-2 text-start text-[11px] text-zinc-300 transition hover:border-sky-500/30 hover:bg-white/[0.05]"
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {draft ? (
              <div className="rounded-xl border border-white/[0.07] bg-[#0e0e12] p-3">
                <p className="text-[12px] font-semibold text-white">
                  {draft.name}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  {draft.explanation}
                </p>
                <div className="mt-2 space-y-1 text-[10px] text-zinc-500">
                  <p>
                    {draft.spec.symbol} · {draft.spec.leverage}X ·{" "}
                    {draft.spec.kind}
                  </p>
                  {draft.spec.labels?.longTrigger ? (
                    <p className="text-brand-400/90">
                      Long: {draft.spec.labels.longTrigger}
                    </p>
                  ) : null}
                  {draft.spec.labels?.shortTrigger ? (
                    <p className="text-loss-500/90">
                      Short: {draft.spec.labels.shortTrigger}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            {err ? (
              <p className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200/90">
                {err}
              </p>
            ) : null}
          </div>

          <div className="shrink-0 border-t border-white/[0.06] p-2.5">
            <div className="mb-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSignalNews((v) => !v)}
                className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                  signalNews
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-white/[0.06] text-zinc-500"
                }`}
              >
                Signal Sources
              </button>
              <span className="text-[9px] text-zinc-600">
                {signalNews ? "News + VIP" : "Off"}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void onChatSend();
                }}
                placeholder={
                  isFa ? "سؤال دارید؟ بپرسید…" : "Got questions? Just ask!"
                }
                className="h-9 min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#111114] px-2.5 text-[12px] text-white placeholder:text-zinc-600"
              />
              <button
                type="button"
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/[0.08] text-zinc-500"
                title="Voice soon"
              >
                <Mic size={14} />
              </button>
              <button
                type="button"
                disabled={busyGen}
                onClick={() => void onChatSend()}
                className="grid h-9 w-9 place-items-center rounded-lg bg-sky-500 text-white disabled:opacity-40"
              >
                {busyGen ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Send size={14} />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right — feed / generated */}
        <div className="flex min-h-0 w-full flex-1 flex-col">
          {draft ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto scroll-thin p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-400">
                Generated
              </p>
              <p className="mt-1 text-[13px] font-semibold text-white">
                {draft.name}
              </p>
              <div className="mt-3 space-y-2 rounded-xl border border-white/[0.07] bg-[#0e0e12] p-3">
                <p className="text-[11px] font-semibold text-zinc-300">
                  Open Trigger
                </p>
                <p className="text-[11px] text-brand-400">
                  Long:{" "}
                  {draft.spec.labels?.longTrigger ||
                    "Event + price up → Long"}
                </p>
                <p className="text-[11px] text-loss-500">
                  Short:{" "}
                  {draft.spec.labels?.shortTrigger ||
                    "Event + price down → Short"}
                </p>
                <p className="text-[10px] text-zinc-600">
                  {isFa
                    ? "پارامترها از چت AI قابل تغییرند."
                    : "Trigger parameters can be modified via AI chat."}
                </p>
              </div>
              <div className="mt-3 space-y-2 rounded-xl border border-white/[0.07] bg-[#0e0e12] p-3">
                <p className="text-[11px] font-semibold text-zinc-300">
                  Close Trigger
                </p>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  TP ROI %
                  <input
                    type="number"
                    value={tp}
                    onChange={(e) => setTp(Number(e.target.value))}
                    className="h-8 w-20 rounded border border-white/[0.08] bg-black/30 px-2 font-mono text-white"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  SL ROI %
                  <input
                    type="number"
                    value={sl}
                    onChange={(e) => setSl(Number(e.target.value))}
                    className="h-8 w-20 rounded border border-white/[0.08] bg-black/30 px-2 font-mono text-white"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  Timezone
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="h-8 rounded border border-white/[0.08] bg-black/30 px-2 text-white"
                  >
                    <option value="UTC+0">UTC+0</option>
                    <option value="UTC+3:30">UTC+3:30</option>
                    <option value="UTC+4">UTC+4</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                disabled={busyGen || accountId == null}
                onClick={() => void prepareConfirm()}
                className="mt-4 h-10 rounded-lg bg-sky-500 text-[13px] font-bold text-white disabled:opacity-40"
              >
                {isFa ? "تأیید" : "Confirm"}
              </button>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="mt-2 text-[11px] text-zinc-500 hover:text-zinc-300"
              >
                ← {isFa ? "بازگشت به فید" : "Back to feed"}
              </button>
            </div>
          ) : (
            <>
              <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-2">
                <div className="flex items-center gap-0.5">
                  {feedTabs.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`rounded px-2 py-1 text-[10px] font-semibold ${
                        tab === t.id
                          ? "bg-white/[0.1] text-white"
                          : "text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void loadFeed()}
                  className="inline-flex items-center gap-1 px-1.5 text-[10px] text-zinc-500"
                >
                  <RefreshCw size={11} />
                  {labels.refresh}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto scroll-thin p-2">
                {loading && cards.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-zinc-500">
                    <Loader2 size={16} className="animate-spin text-sky-400" />
                    {labels.loading}
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {cards.map((c) => (
                      <li
                        key={String(c.id)}
                        className="rounded-xl border border-white/[0.07] bg-[#0e0e12] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-[10px] uppercase tracking-wide text-zinc-500">
                              {c.kind.replace(/_/g, " ")}
                            </p>
                            <p className="mt-0.5 text-[13px] font-semibold text-white">
                              {c.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-zinc-400">
                              {c.symbol.replace(/-SWAP-/, "")} · {c.leverage}X
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold text-orange-300">
                            <Flame size={10} />
                            {Math.round(c.heat)}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div className="rounded-lg bg-black/25 px-2 py-1.5">
                            <p className="text-[9px] text-zinc-500">7D WR</p>
                            <p className="font-mono text-[12px] font-semibold text-white">
                              {c.winRate7d.toFixed(1)}%
                            </p>
                          </div>
                          <div className="rounded-lg bg-black/25 px-2 py-1.5">
                            <p className="text-[9px] text-zinc-500">7D ROI</p>
                            <p
                              className={`font-mono text-[12px] font-semibold ${
                                c.roi7d >= 0
                                  ? "text-brand-400"
                                  : "text-loss-500"
                              }`}
                            >
                              {c.roi7d >= 0 ? "+" : ""}
                              {c.roi7d.toFixed(2)}%
                            </p>
                          </div>
                        </div>
                        {c.summary ? (
                          <p className="mt-2 line-clamp-2 text-[10px] text-zinc-500">
                            {c.summary}
                          </p>
                        ) : null}
                        <button
                          type="button"
                          disabled={!c.spec}
                          onClick={() => selectCard(c)}
                          className="mt-2.5 h-9 w-full rounded-lg bg-sky-500 text-[12px] font-bold text-white disabled:opacity-40"
                        >
                          {labels.createStrategy}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.06] px-3 py-2 text-[10px] text-zinc-500">
        <span>
          {labels.wallet}:{" "}
          <span className="font-mono text-zinc-300">
            {balanceUsdt.toFixed(2)} USDT
          </span>
        </span>
        <Link href="/wallet" className="text-sky-400 hover:underline">
          {labels.deposit}
        </Link>
        <button
          type="button"
          onClick={onSwitchToTrade}
          className="text-zinc-400 hover:text-white"
        >
          Trade →
        </button>
      </div>

      <AiStrategyConfirmModal
        open={confirmOpen}
        balanceUsdt={balanceUsdt}
        minMargin={20}
        mark={mark}
        symbol={symbol}
        lang={isFa ? "fa" : "en"}
        policyLabel={labels.policy}
        lowBalanceLabel={labels.lowBalance}
        depositHref="/wallet"
        onClose={() => setConfirmOpen(false)}
        onConfirm={(margin, agreed) => onConfirmRun(margin, agreed)}
      />
    </div>
  );
}
