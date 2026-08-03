"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type AccountRow = {
  id: number;
  label: string;
  type: string;
  balance: string | number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  leadAccountId: number;
  leadName: string;
  onDone?: () => void;
};

export default function CopyAllocateModal({
  open,
  onClose,
  leadAccountId,
  leadName,
  onDone,
}: Props) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [amount, setAmount] = useState("100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    void (async () => {
      try {
        await api.get("/auth/profile");
      } catch {
        router.push(
          `/login?next=/copy-trade/trader/${leadAccountId}`,
        );
        return;
      }
      try {
        const res = await api.get<AccountRow[]>("/accounts");
        const list = (Array.isArray(res.data) ? res.data : []).filter(
          (a) => a.type === "real" || a.type === "demo",
        );
        setAccounts(list);
        const real = list.find((a) => a.type === "real");
        setSourceId((real ?? list[0])?.id ?? null);
      } catch {
        setAccounts([]);
      }
    })();
  }, [open, leadAccountId, router]);

  if (!open) return null;

  async function submit() {
    setError("");
    if (!sourceId) {
      setError(t(lang, "copy.allocNeedAccount"));
      return;
    }
    const amt = Number(amount);
    if (!(amt >= 10)) {
      setError(t(lang, "copy.allocMin"));
      return;
    }
    setBusy(true);
    try {
      await api.post("/copy-trade/follow", {
        leadAccountId,
        sourceAccountId: sourceId,
        amount: amt,
      });
      onDone?.();
      onClose();
      router.push("/copy-trade/history");
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      setError(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : t(lang, "copy.allocErr"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/70"
        aria-label="Close"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md border border-white/10 bg-[#0c0c0e] p-6 shadow-2xl">
        <h2 className="text-[16px] font-semibold text-white">
          {t(lang, "copy.allocTitle")}
        </h2>
        <p className="mt-1 text-[13px] text-zinc-500">
          {t(lang, "copy.allocSub", { name: leadName })}
        </p>

        <label className="mt-5 block text-[11px] uppercase tracking-wider text-zinc-500">
          {t(lang, "copy.allocAccount")}
          <select
            value={sourceId ?? ""}
            onChange={(e) => setSourceId(Number(e.target.value))}
            className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 text-[13px] text-white outline-none focus:border-brand-400/50"
          >
            {accounts.length === 0 && (
              <option value="">{t(lang, "copy.allocNoAccounts")}</option>
            )}
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                #{a.id} {a.label} ({a.type}) —{" "}
                {Number(a.balance).toLocaleString(undefined, {
                  maximumFractionDigits: 2,
                })}{" "}
                USDT
              </option>
            ))}
          </select>
        </label>

        <label className="mt-3 block text-[11px] uppercase tracking-wider text-zinc-500">
          {t(lang, "copy.allocAmount")}
          <input
            type="number"
            min={10}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1.5 w-full border border-white/10 bg-black/40 px-3 py-2 font-mono text-[13px] text-white outline-none focus:border-brand-400/50"
          />
        </label>

        <p className="mt-3 text-[12px] leading-relaxed text-zinc-500">
          {t(lang, "copy.allocHint")}
        </p>

        {error && (
          <p className="mt-3 border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
            {error}
          </p>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-white/14 px-3 py-2.5 text-[13px] font-semibold text-zinc-300 hover:text-white"
          >
            {t(lang, "copy.allocCancel")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="flex-1 bg-brand-500 px-3 py-2.5 text-[13px] font-semibold text-black hover:bg-brand-400 disabled:opacity-50"
          >
            {busy ? "…" : t(lang, "copy.allocSubmit")}
          </button>
        </div>
      </div>
    </div>
  );
}
