"use client";

import { useState } from "react";

export default function TradeConfirmModal({
  open,
  locale = "fa",
  preview,
  totpRequired,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  locale?: string;
  preview: Record<string, unknown>;
  totpRequired?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (totpCode?: string) => void;
}) {
  const [code, setCode] = useState("");
  const fa = locale === "fa";
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121214] p-5 shadow-2xl">
        <h3 className="text-lg font-semibold text-white">
          {fa ? "تأیید سفارش AI" : "Confirm AI order"}
        </h3>
        <p className="mt-1 text-sm text-zinc-400">
          {fa
            ? "این سفارش فقط روی حساب دمو اجرا می‌شود. قبل از تأیید جزئیات را چک کن."
            : "This places a DEMO order only. Review details before confirming."}
        </p>
        <pre className="mt-4 max-h-48 overflow-auto rounded-xl bg-black/40 p-3 text-[11px] leading-relaxed text-emerald-200/90">
          {JSON.stringify(preview, null, 2)}
        </pre>
        {totpRequired ? (
          <label className="mt-4 block text-sm text-zinc-300">
            {fa ? "کد احراز هویت (2FA)" : "Authenticator code (2FA)"}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-white outline-none focus:border-emerald-500/50"
              placeholder="123456"
            />
          </label>
        ) : null}
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="flex-1 rounded-xl border border-white/10 py-2.5 text-sm text-zinc-300 hover:bg-white/5"
          >
            {fa ? "انصراف" : "Cancel"}
          </button>
          <button
            type="button"
            disabled={busy || (totpRequired && code.length < 6)}
            onClick={() => onConfirm(totpRequired ? code : undefined)}
            className="flex-1 rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-40"
          >
            {busy ? "…" : fa ? "تأیید و اجرا" : "Confirm & run"}
          </button>
        </div>
      </div>
    </div>
  );
}
