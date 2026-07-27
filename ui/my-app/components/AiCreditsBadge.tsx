"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Sparkles, X } from "lucide-react";
import {
  fetchAiCreditPackages,
  fetchAiCredits,
  formatRial,
  startAiCreditCharge,
  type AiCreditPackage,
} from "@/lib/ai-credits";

function ChargeModal({
  packages,
  onClose,
}: {
  packages: AiCreditPackage[];
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  async function buy(packageId: string) {
    setError(null);
    setBusyId(packageId);
    try {
      const url = await startAiCreditCharge(packageId);
      window.location.href = url;
    } catch (err) {
      setError(
        (err as { response?: { data?: { message?: string } }; message?: string })
          ?.response?.data?.message ??
          (err as Error).message ??
          "خطا در اتصال به درگاه",
      );
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-[#09090b]/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-border-subtle bg-surface p-5 shadow-floating"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-credits-title"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute end-3 top-3 rounded-md p-1 text-muted transition hover:bg-surface-sunken hover:text-foreground"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div className="mb-4 flex items-center gap-2 pe-8">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/15 text-brand-400">
            <Sparkles size={18} />
          </span>
          <div>
            <h2
              id="ai-credits-title"
              className="text-sm font-semibold text-foreground"
            >
              شارژ توکن هوش مصنوعی
            </h2>
            <p className="text-xs text-muted">درگاه زرین‌پال (سندباکس)</p>
          </div>
        </div>

        <ul className="space-y-2">
          {packages.map((pack) => (
            <li key={pack.id}>
              <button
                type="button"
                disabled={busyId != null}
                onClick={() => buy(pack.id)}
                className="flex w-full items-center justify-between rounded-xl border border-border-subtle bg-surface-sunken/60 px-3 py-3 text-start transition hover:border-brand-500/40 hover:bg-surface-sunken disabled:opacity-60"
              >
                <span>
                  <span className="block text-sm font-semibold text-foreground">
                    {pack.label}
                  </span>
                  <span className="text-xs text-muted">
                    {pack.credits} تحلیل AI
                  </span>
                </span>
                <span className="text-sm font-medium text-brand-400">
                  {busyId === pack.id ? "…" : formatRial(pack.amountRial)}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {error && (
          <p className="mt-3 text-xs text-red-400" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export default function AiCreditsBadge({
  loggedIn,
  compact = false,
}: {
  loggedIn: boolean;
  /** Tighter control for narrow nav bars (mobile). */
  compact?: boolean;
}) {
  const [credits, setCredits] = useState<number | null>(null);
  const [packages, setPackages] = useState<AiCreditPackage[]>([]);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const refresh = useCallback(async () => {
    if (!loggedIn) return;
    try {
      const [bal, packs] = await Promise.all([
        fetchAiCredits(),
        fetchAiCreditPackages(),
      ]);
      setCredits(bal);
      setPackages(packs);
    } catch {
      setCredits(null);
    }
  }, [loggedIn]);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  if (!loggedIn) {
    return (
      <Link
        href="/login"
        className={`flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-sunken/50 text-xs font-medium text-muted transition hover:border-brand-500/40 hover:text-foreground ${
          compact ? "px-2 py-1.5" : "px-2.5 py-1.5"
        }`}
        title="ورود برای توکن AI"
      >
        <Sparkles size={14} className="text-brand-400" />
        {!compact && <span className="hidden sm:inline">توکن AI</span>}
      </Link>
    );
  }

  return (
    <>
      <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"}`}>
        <div
          className={`flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-500/10 text-xs font-semibold text-brand-300 ${
            compact ? "px-2 py-1.5" : "px-2.5 py-1.5"
          }`}
          title="موجودی توکن هوش مصنوعی"
        >
          <Sparkles size={14} className="text-brand-400" />
          <span className="tabular-nums">
            {credits == null ? "…" : credits}
          </span>
          {!compact && <span className="hidden text-muted sm:inline">توکن</span>}
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`rounded-full bg-brand-500 text-xs font-bold text-[#09090b] transition hover:bg-brand-400 ${
            compact ? "px-2.5 py-1.5" : "px-3 py-1.5"
          }`}
          title="شارژ توکن هوش مصنوعی"
        >
          {compact ? "+" : "خرید"}
        </button>
      </div>

      {mounted &&
        open &&
        createPortal(
          <ChargeModal packages={packages} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
