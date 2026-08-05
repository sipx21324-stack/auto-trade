"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

export default function AiStrategyConfirmModal({
  open,
  balanceUsdt,
  minMargin,
  mark,
  symbol,
  lang,
  policyLabel,
  lowBalanceLabel,
  depositHref,
  onClose,
  onConfirm,
}: {
  open: boolean;
  balanceUsdt: number;
  minMargin: number;
  mark: number | null;
  symbol: string;
  lang: "fa" | "en";
  policyLabel: string;
  lowBalanceLabel: string;
  depositHref: string;
  onClose: () => void;
  onConfirm: (marginUsdt: number, agreed: boolean) => Promise<void>;
}) {
  const isFa = lang === "fa";
  const [pct, setPct] = useState(25);
  const [agreed, setAgreed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const margin = useMemo(() => {
    const raw = (balanceUsdt * pct) / 100;
    return Math.max(minMargin, Number(raw.toFixed(2)));
  }, [balanceUsdt, pct, minMargin]);

  const insufficient = balanceUsdt + 1e-8 < minMargin;

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4">
      <div
        className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#121216] p-4 shadow-2xl"
        role="dialog"
        aria-modal
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-400">
              CELORAX AI
            </p>
            <h2 className="mt-1 text-[16px] font-semibold text-white">
              {isFa ? "تأیید و اجرا" : "Confirm and Run"}
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              {symbol}
              {mark != null ? ` · mark ${mark}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-500 hover:text-white"
          >
            ✕
          </button>
        </div>

        {insufficient ? (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-100">
            {lowBalanceLabel}{" "}
            <Link href={depositHref} className="font-semibold underline">
              {isFa ? "واریز" : "Deposit"}
            </Link>
          </div>
        ) : null}

        <label className="mt-4 block text-[11px] font-medium text-zinc-400">
          {isFa ? "سرمایه (USDT)" : "Investment (USDT)"}
          <span className="ms-1 text-zinc-600">≥ {minMargin}</span>
          <input
            type="number"
            value={margin}
            readOnly
            className="mt-1 h-10 w-full rounded-lg border border-white/[0.08] bg-black/30 px-3 font-mono text-white"
          />
        </label>

        <div className="mt-3">
          <div className="flex justify-between text-[10px] text-zinc-500">
            <span>0%</span>
            <span>{pct}%</span>
            <span>100%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={pct}
            onChange={(e) => setPct(Number(e.target.value))}
            className="mt-1 w-full accent-sky-500"
          />
        </div>

        <p className="mt-2 text-[11px] text-zinc-500">
          {isFa ? "فیوچرز" : "Futures"}{" "}
          <span className="font-mono text-zinc-300">
            {balanceUsdt.toFixed(2)} USDT
          </span>
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-zinc-600">
          {isFa
            ? "اگر موجودی کافی نباشد، استراتژی سفارش جدید نمی‌گذارد تا شارژ شود."
            : "If funds are insufficient, the strategy stops placing new orders until funded."}
        </p>

        <label className="mt-3 flex items-start gap-2 text-[11px] text-zinc-400">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5"
          />
          <span>{policyLabel}</span>
        </label>

        {err ? (
          <p className="mt-2 text-[11px] text-loss-500">{err}</p>
        ) : null}

        <button
          type="button"
          disabled={busy || insufficient || !agreed}
          onClick={() => {
            setBusy(true);
            setErr(null);
            void onConfirm(margin, agreed)
              .catch((e: unknown) => {
                const msg = (e as { response?: { data?: { message?: string } } })
                  ?.response?.data?.message;
                setErr(
                  typeof msg === "string"
                    ? msg
                    : isFa
                      ? "اجرا ناموفق بود"
                      : "Failed to arm strategy",
                );
              })
              .finally(() => setBusy(false));
          }}
          className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-sky-500 text-[13px] font-bold text-white disabled:opacity-40"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : null}
          {isFa ? "تأیید و اجرا" : "Confirm and Run"}
        </button>
      </div>
    </div>
  );
}
