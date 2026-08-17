"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Send } from "lucide-react";
import {
  armAiStrategy,
  chatAiStrategy,
  createAiStrategyInstance,
  generateAiStrategy,
  type AiStrategyInstance,
  type AiStrategySpec,
} from "@/lib/ai-strategy";
import { useLanguage } from "@/lib/i18n/context";
import { t, type Lang } from "@/lib/i18n/register";
import AiStrategyConfirmModal from "./AiStrategyConfirmModal";

export type StrategyApplyPayload = {
  side: "long" | "short";
  leverage: number;
  stopLossPct: number;
  takeProfitPct: number;
  name: string;
};

function underlyingOf(symbol: string) {
  return symbol.replace(/-SWAP-.*$/i, "").replace(/USDT$/i, "") || "BTC";
}

function fill(template: string, base: string) {
  return template.replace(/\{base\}/g, base);
}

type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

type Draft = {
  name: string;
  explanation: string;
  spec: AiStrategySpec;
};

type Props = {
  symbol: string;
  mark: number | null;
  accountId: number | null;
  balanceUsdt: number;
  lang?: Lang;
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

function welcome(base: string, isFa: boolean): ChatMsg {
  return {
    id: "welcome",
    role: "assistant",
    text: isFa
      ? `سلام — استراتژی‌ساز ${base} هستم.\nبگو چه می‌خوای؛ مثلاً «اسکالپ خبری» یا «لانگ روی بریک‌اوت». بعد می‌تونی Confirm کنی.`
      : `Hi — I'm the ${base} strategy bot.\nTell me what you want, e.g. "news scalp" or "long on breakout". Then you can Confirm.`,
  };
}

export default function DeskAiStrategy({
  symbol,
  mark,
  accountId,
  balanceUsdt,
  lang: langProp,
  onApply,
  onSwitchToTrade,
  onArmed,
  labels,
}: Props) {
  const { lang: ctxLang } = useLanguage();
  const lang = langProp || ctxLang;
  const isFa = lang === "fa";
  const base = underlyingOf(symbol);
  const bottomRef = useRef<HTMLDivElement>(null);

  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    welcome(base, isFa),
  ]);
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tp, setTp] = useState(10);
  const [sl, setSl] = useState(10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [instanceId, setInstanceId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(true);

  useEffect(() => {
    setMessages([welcome(base, isFa)]);
    setDraft(null);
    setPrompt("");
    setErr(null);
    setConfirmOpen(false);
    setInstanceId(null);
    setShowForm(true);
  }, [symbol, base, isFa]);

  useEffect(() => {
    if (!draft) return;
    setTp(Number(draft.spec.close?.tpRoiPct ?? 10));
    setSl(Number(draft.spec.close?.slRoiPct ?? 10));
  }, [draft]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, draft, busy]);

  function bindSpec(spec: AiStrategySpec): AiStrategySpec {
    return { ...spec, symbol };
  }

  function push(msg: Omit<ChatMsg, "id">) {
    setMessages((prev) => [
      ...prev,
      { ...msg, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
    ]);
  }

  async function sendChat(raw?: string) {
    const text = (raw ?? prompt).trim();
    if (!text || busy) return;

    setPrompt("");
    setErr(null);
    push({ role: "user", text });
    setBusy(true);

    try {
      if (!draft) {
        const data = await generateAiStrategy({
          prompt: text,
          symbol,
          lang: isFa ? "fa" : "en",
        });
        const next: Draft = {
          name: data.name,
          explanation: data.explanation,
          spec: bindSpec(data.spec),
        };
        setDraft(next);
        setShowForm(true);
        push({ role: "assistant", text: data.explanation });
      } else {
        const data = await chatAiStrategy({
          message: text,
          spec: bindSpec(draft.spec),
          lang: isFa ? "fa" : "en",
        });
        const nextSpec = bindSpec({
          ...data.spec,
          close: {
            tpRoiPct: Number(data.spec.close?.tpRoiPct ?? tp) || tp,
            slRoiPct: Number(data.spec.close?.slRoiPct ?? sl) || sl,
          },
        });
        setDraft({
          name: nextSpec.labels?.title || draft.name,
          explanation: data.reply,
          spec: nextSpec,
        });
        setShowForm(true);
        push({ role: "assistant", text: data.reply });
      }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      const fail =
        typeof msg === "string"
          ? msg
          : isFa
            ? "چت ناموفق بود — دوباره بفرست"
            : "Chat failed — try again";
      setErr(fail);
      push({ role: "assistant", text: fail });
    } finally {
      setBusy(false);
    }
  }

  async function persistInstance(thenArm: boolean) {
    if (!draft) return;
    if (accountId == null) {
      setErr(
        isFa ? "اول حساب فیوچرز را انتخاب کن" : "Select a futures account first",
      );
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const deskSpec = bindSpec({
        ...draft.spec,
        close: { tpRoiPct: tp, slRoiPct: sl },
      });
      const inst = await createAiStrategyInstance({
        accountId,
        name: draft.name,
        symbol,
        spec: deskSpec,
        explanation: draft.explanation,
        tpRoiPct: tp,
        slRoiPct: sl,
        timezone: "UTC+4",
        marginUsdt: Math.max(20, Math.min(balanceUsdt || 20, 20)),
      });
      setInstanceId(inst.id);
      onApply({
        side: deskSpec.sideMode === "short" ? "short" : "long",
        leverage: deskSpec.leverage || 20,
        stopLossPct: sl / Math.max(1, deskSpec.leverage || 20),
        takeProfitPct: tp / Math.max(1, deskSpec.leverage || 20),
        name: draft.name,
      });
      if (thenArm) {
        setConfirmOpen(true);
      } else {
        onArmed?.(inst);
        push({
          role: "assistant",
          text: isFa ? "Draft ذخیره شد." : "Draft saved.",
        });
      }
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(
        typeof msg === "string"
          ? msg
          : isFa
            ? "ذخیره ناموفق بود"
            : "Save failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmRun(marginUsdt: number, agreed: boolean) {
    if (instanceId == null) return;
    const inst = await armAiStrategy(instanceId, {
      marginUsdt,
      tpRoiPct: tp,
      slRoiPct: sl,
      timezone: "UTC+4",
      addOnRepeat: false,
      agreed,
    });
    setConfirmOpen(false);
    onArmed?.(inst);
    push({
      role: "assistant",
      text: isFa
        ? "استراتژی فعال شد (Armed)."
        : "Strategy armed and running.",
    });
  }

  const chips = isFa
    ? [
        `اسکالپ خبری روی ${base}`,
        `بریک‌اوت لانگ ${base}`,
        `واکنش قیمت ±۰.۵٪ در ۵ دقیقه`,
      ]
    : [
        `News scalp on ${base}`,
        `Breakout long ${base}`,
        `Price reaction ±0.5% in 5m`,
      ];

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#0b0b0d]">
      {/* Header */}
      <div className="shrink-0 border-b border-white/[0.06] px-3 py-2.5">
        <p className="text-[13px] font-semibold text-white">
          {fill(t(lang, "aiStrategy.title"), base)}
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          {t(lang, "aiStrategy.chatSub")}
        </p>
      </div>

      {/* Messages */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[92%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap ${
                m.role === "user"
                  ? "bg-sky-500 text-white"
                  : "border border-white/[0.08] bg-[#121214] text-zinc-300"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}

        {busy ? (
          <div className="flex items-center gap-2 text-[11px] text-zinc-500">
            <Loader2 size={14} className="animate-spin text-sky-400" />
            {isFa ? "در حال فکر…" : "Thinking…"}
          </div>
        ) : null}

        {/* Generated strategy card */}
        {draft && showForm ? (
          <div className="rounded-xl border border-sky-500/25 bg-[#0e1218] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                {t(lang, "aiStrategy.generated")}
              </span>
              <p className="text-[13px] font-semibold text-white">{draft.name}</p>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="ms-auto text-[10px] text-zinc-500 hover:text-zinc-300"
              >
                {isFa ? "مخفی" : "Hide"}
              </button>
            </div>

            <div className="mt-2 rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-2">
              <p className="font-mono text-[12px] text-white">
                {base}USDT {t(lang, "aiStrategy.perpetual")}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-zinc-400">
                  {t(lang, "aiStrategy.hedgeMode")}
                </span>
                <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-zinc-400">
                  {t(lang, "aiStrategy.isolated")}
                </span>
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                  {draft.spec.leverage}X
                </span>
              </div>
            </div>

            <div className="mt-3">
              <p className="text-[11px] font-semibold text-white">
                {t(lang, "aiStrategy.openTrigger")}
              </p>
              <div className="mt-1.5 space-y-1.5">
                {draft.spec.sideMode !== "short" ? (
                  <div className="rounded-lg border border-brand-500/20 bg-brand-500/5 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-brand-400">Long</p>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      {draft.spec.labels?.longTrigger || "—"}
                    </p>
                  </div>
                ) : null}
                {draft.spec.sideMode !== "long" ? (
                  <div className="rounded-lg border border-loss-500/20 bg-loss-500/5 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-loss-500">Short</p>
                    <p className="mt-0.5 text-[11px] text-zinc-300">
                      {draft.spec.labels?.shortTrigger || "—"}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mt-3">
              <p className="text-[11px] font-semibold text-white">
                {t(lang, "aiStrategy.closeTrigger")}
              </p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-2">
                  <span className="block text-[10px] text-zinc-500">
                    {t(lang, "aiStrategy.tp")}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    <input
                      type="number"
                      value={tp}
                      onChange={(e) => setTp(Number(e.target.value))}
                      className="w-full bg-transparent font-mono text-[14px] text-white outline-none"
                    />
                    <span className="text-[11px] text-zinc-500">%</span>
                  </div>
                </label>
                <label className="rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-2">
                  <span className="block text-[10px] text-zinc-500">
                    {t(lang, "aiStrategy.sl")}
                  </span>
                  <div className="mt-1 flex items-center gap-1">
                    <input
                      type="number"
                      value={sl}
                      onChange={(e) => setSl(Number(e.target.value))}
                      className="w-full bg-transparent font-mono text-[14px] text-white outline-none"
                    />
                    <span className="text-[11px] text-zinc-500">%</span>
                  </div>
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || accountId == null}
              onClick={() => void persistInstance(true)}
              className="mt-3 h-11 w-full rounded-xl bg-sky-500 text-[13px] font-bold text-white disabled:opacity-40"
            >
              {busy ? (
                <Loader2 className="mx-auto animate-spin" size={18} />
              ) : (
                t(lang, "aiStrategy.armNow")
              )}
            </button>
            <button
              type="button"
              disabled={busy || accountId == null}
              onClick={() => void persistInstance(false)}
              className="mt-2 h-9 w-full rounded-xl border border-white/[0.1] text-[12px] font-semibold text-zinc-300 disabled:opacity-40"
            >
              {t(lang, "aiStrategy.saveDraft")}
            </button>
          </div>
        ) : null}

        {draft && !showForm ? (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="w-full rounded-xl border border-sky-500/30 bg-sky-500/10 py-2 text-[12px] font-semibold text-sky-300"
          >
            {t(lang, "aiStrategy.viewStrategy")}
          </button>
        ) : null}

        {err ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
            {err}
          </p>
        ) : null}

        <div ref={bottomRef} />
      </div>

      {/* Composer — always available */}
      <div className="shrink-0 border-t border-white/[0.06] bg-[#0b0b0d] p-3">
        {!draft && !busy ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => void sendChat(c)}
                className="rounded-full border border-white/[0.08] bg-[#121214] px-2.5 py-1 text-[10px] text-zinc-400 hover:border-sky-500/40 hover:text-zinc-200"
              >
                {c}
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex gap-1.5">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendChat();
              }
            }}
            disabled={busy}
            placeholder={t(lang, "aiStrategy.chatPlaceholder")}
            className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#121214] px-3 text-[12px] text-white outline-none placeholder:text-zinc-600 focus:border-sky-500/40 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={busy || !prompt.trim()}
            onClick={() => void sendChat()}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-500 text-white disabled:opacity-40"
            title={isFa ? "ارسال" : "Send"}
          >
            {busy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Send size={16} />
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onSwitchToTrade}
          className="mt-2 w-full text-center text-[10px] text-zinc-600 hover:text-zinc-400"
        >
          {t(lang, "aiStrategy.manual")}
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
