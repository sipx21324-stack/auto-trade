"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Atom,
  ChevronDown,
  Lightbulb,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import {
  aiChat,
  fetchAiCopilotBootstrap,
  type AiCopilotCard,
} from "@/lib/ai";
import { confirmAiTrader } from "@/lib/lean-ai";
import TradeConfirmModal from "@/components/TradeConfirmModal";
import { useLanguage } from "@/lib/i18n/context";

type Msg = { role: "user" | "assistant"; content: string };

function CardView({
  card,
  locale,
}: {
  card: AiCopilotCard;
  locale: string;
}) {
  const fa = locale === "fa";
  if (card.type === "guide") {
    const inner = (
      <div className="flex items-start gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 transition hover:bg-white/[0.05]">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-200">
          <Lightbulb className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-zinc-100">
            {card.title}
          </span>
          <span className="mt-0.5 block text-[12px] leading-relaxed text-zinc-400">
            {card.summary}
          </span>
        </span>
        <span className="self-center text-zinc-600">›</span>
      </div>
    );
    return card.href ? (
      <Link href={card.href} className="block">
        {inner}
      </Link>
    ) : (
      inner
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-white/[0.06] to-white/[0.02]">
      <div className="px-4 pb-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-zinc-50">{card.title}</p>
          {card.changePct != null ? (
            <span
              className={`text-xs font-bold ${
                card.changePct >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {card.changePct >= 0 ? "+" : ""}
              {card.changePct.toFixed(2)}%
            </span>
          ) : null}
        </div>
        {card.price != null ? (
          <p className="mt-1 font-mono text-lg font-semibold text-zinc-100">
            {Number(card.price).toLocaleString(fa ? "fa-IR" : "en-US")}
          </p>
        ) : null}
        <p className="mt-2 text-[12px] leading-relaxed text-zinc-400">
          {card.summary}
        </p>
      </div>
      {card.cta ? (
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] bg-black/25 px-4 py-2.5">
          <p className="text-[11px] text-zinc-500">{card.cta.label}</p>
          <Link
            href={card.cta.href}
            className="rounded-lg bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-zinc-100 ring-1 ring-white/[0.1] hover:bg-white/[0.12]"
          >
            {fa ? "باز کردن" : "Open now"}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export default function AiCopilotPanel({
  symbol = "btc_usdt",
}: {
  symbol?: string;
}) {
  const { lang } = useLanguage();
  const locale = lang === "fa" || lang === "ar" ? "fa" : "en";
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [cards, setCards] = useState<AiCopilotCard[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [greeting, setGreeting] = useState("");
  const [configured, setConfigured] = useState(true);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    instruction: string;
    preview: Record<string, unknown>;
    totpRequired?: boolean;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => setMounted(true), []);

  const bootstrap = useCallback(async () => {
    try {
      const data = await fetchAiCopilotBootstrap({
        symbol,
        locale,
        sessionId: sessionId ?? undefined,
      });
      setSessionId(data.sessionId);
      setCards(data.cards ?? []);
      setSuggestions(data.suggestions ?? []);
      setGreeting(data.greeting);
      setConfigured(data.configured !== false);
    } catch {
      setConfigured(false);
      setGreeting(
        locale === "fa"
          ? "AI فعلاً در دسترس نیست."
          : "AI is temporarily unavailable.",
      );
    }
  }, [symbol, locale, sessionId]);

  useEffect(() => {
    if (open) void bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh on open/symbol/locale
  }, [open, symbol, locale]);

  useEffect(() => {
    scroller.current?.scrollTo({
      top: scroller.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    setErr(null);
    setInput("");
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setBusy(true);
    try {
      const res = await aiChat(msg, {
        symbol,
        sessionId: sessionId ?? undefined,
        locale,
      });
      if (res.sessionId) setSessionId(res.sessionId);
      if (res.cards?.length) setCards(res.cards);
      if (res.suggestions?.length) setSuggestions(res.suggestions);
      setMessages((m) => [
        ...m,
        { role: "assistant", content: res.reply || res.response },
      ]);
      if (res.pendingAction) {
        setPending({
          instruction:
            res.pendingAction.instruction ||
            String(
              (res.pendingAction.preview as { args?: { instruction?: string } })
                ?.args?.instruction || msg,
            ),
          preview: res.pendingAction.preview || {},
          totpRequired: Boolean(res.pendingAction.totpRequired),
        });
      }
    } catch (e: unknown) {
      const ax = e as { response?: { status?: number }; message?: string };
      const status = ax.response?.status;
      setErr(
        status === 504 || status === 502
          ? locale === "fa"
            ? "زمان پاسخ تمام شد. برای بک‌تست کامل برو به آزمایشگاه استراتژی یا دوباره کوتاه‌تر بپرس."
            : "Request timed out. Use Strategy Lab for full backtests, or retry a shorter question."
          : ax.message || (locale === "fa" ? "خطای درخواست AI" : "AI request failed"),
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmPending(totpCode?: string) {
    if (!pending) return;
    setConfirmBusy(true);
    setErr(null);
    try {
      const out = await confirmAiTrader({
        instruction: pending.instruction,
        confirm: true,
        totpCode,
      });
      const detail =
        (out as { order?: { detail?: string; status?: string; positionId?: number } })
          ?.order?.detail ||
        JSON.stringify(out).slice(0, 280);
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content:
            locale === "fa"
              ? `نتیجه تأیید: ${detail}`
              : `Confirm result: ${detail}`,
        },
      ]);
      setPending(null);
    } catch (e) {
      setErr((e as Error)?.message || "Confirm failed");
    } finally {
      setConfirmBusy(false);
    }
  }

  const panel = (
    <div
      className={`fixed z-[80] flex flex-col overflow-hidden border border-white/[0.1] bg-[#12141a]/95 shadow-2xl shadow-black/50 backdrop-blur-xl ${
        expanded
          ? "inset-3 rounded-2xl sm:inset-6"
          : "bottom-20 end-4 h-[min(640px,78dvh)] w-[min(380px,calc(100vw-2rem))] rounded-2xl sm:bottom-6 sm:end-6"
      }`}
      dir={locale === "fa" ? "rtl" : "ltr"}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/30">
            <Atom className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-zinc-50">
              {locale === "fa" ? "AI بینگو" : "AI Bingo"}
            </p>
            <p className="text-[10px] text-zinc-500">
              {locale === "fa" ? "دستیار معاملاتی CELORAX" : "CELORAX Copilot"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
            aria-label="Expand"
          >
            {expanded ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {cards.map((c) => (
          <CardView key={c.id} card={c} locale={locale} />
        ))}

        {greeting ? (
          <p className="px-1 text-[13px] leading-relaxed text-zinc-300">
            {greeting}
          </p>
        ) : null}

        {messages.map((m, i) => (
          <div
            key={`${m.role}-${i}`}
            className={`max-w-[92%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${
              m.role === "user"
                ? "ms-auto bg-violet-500/20 text-violet-50"
                : "me-auto bg-white/[0.05] text-zinc-200"
            }`}
          >
            {m.content}
          </div>
        ))}

        {busy ? (
          <p className="text-[12px] text-zinc-500">AI در حال فکر کردن…</p>
        ) : null}
        {err ? (
          <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-[12px] text-rose-300">
            {err}
          </p>
        ) : null}
        {!configured ? (
          <p className="text-[12px] text-amber-300/90">
            OpenRouter / DeepSeek هنوز پیکربندی نشده.
          </p>
        ) : null}
      </div>

      {suggestions.length ? (
        <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-white/[0.06] px-3 py-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy || !configured}
              onClick={() => void send(s)}
              className="shrink-0 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-white/[0.07] disabled:opacity-40"
            >
              {s} ↗
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="flex shrink-0 items-center gap-2 border-t border-white/[0.08] px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            locale === "fa"
              ? "هر سوالی درباره سرمایه‌گذاری بپرس…"
              : "Ask anything about investing"
          }
          disabled={busy || !configured}
          className="min-w-0 flex-1 rounded-full border border-white/[0.1] bg-black/40 px-4 py-2.5 text-sm text-zinc-100 outline-none placeholder:text-zinc-600 focus:border-violet-400/40"
        />
        <button
          type="submit"
          disabled={busy || !configured || !input.trim()}
          className="grid h-10 w-10 place-items-center rounded-full bg-violet-500 text-white hover:bg-violet-400 disabled:opacity-40"
          aria-label="Send"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

      {!expanded ? (
        <button
          type="button"
          onClick={() =>
            scroller.current?.scrollTo({
              top: scroller.current.scrollHeight,
              behavior: "smooth",
            })
          }
          className="absolute bottom-[4.75rem] start-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-black/50 p-1 text-zinc-400"
          aria-label="Scroll down"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );

  if (!mounted) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-24 start-4 z-[70] flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-900/40 hover:bg-violet-500 sm:bottom-6 sm:start-6"
      >
        <Sparkles className="h-4 w-4" />
        AI Bingo
      </button>
      {open ? createPortal(panel, document.body) : null}
      <TradeConfirmModal
        open={Boolean(pending)}
        locale={locale}
        preview={pending?.preview || {}}
        totpRequired={pending?.totpRequired}
        busy={confirmBusy}
        onCancel={() => setPending(null)}
        onConfirm={(code) => void confirmPending(code)}
      />
    </>
  );
}
