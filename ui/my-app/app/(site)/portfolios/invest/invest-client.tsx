"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { READY_PORTFOLIOS } from "@/lib/ready-portfolios";

export default function InvestClient({ portfolioId }: { portfolioId: string }) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const router = useRouter();
  const Back = dir === "rtl" ? ArrowRight : ArrowLeft;

  const portfolio = useMemo(
    () => READY_PORTFOLIOS.find((p) => p.id === portfolioId) ?? null,
    [portfolioId],
  );

  const [amount, setAmount] = useState("10");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  if (!portfolio) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center" dir={dir}>
        <p className="text-zinc-400">{t(lang, "portfolio.missing")}</p>
        <Link
          href="/portfolios"
          className="mt-4 inline-flex text-brand-400 hover:text-brand-300"
        >
          {t(lang, "portfolio.browse")}
        </Link>
      </div>
    );
  }

  async function submit() {
    const n = Number(amount);
    if (!(n >= 10)) {
      setFlash(t(lang, "portfolio.minAmount"));
      return;
    }
    setBusy(true);
    setFlash(null);
    try {
      // Allocation API will plug in here; for now confirm UX path.
      await new Promise((r) => setTimeout(r, 450));
      setFlash(t(lang, "portfolio.queued"));
      setTimeout(() => router.push("/portfolios"), 900);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-8 sm:px-6" dir={dir}>
      <Link
        href="/portfolios"
        className="inline-flex items-center gap-1.5 text-[13px] text-zinc-500 transition hover:text-white"
      >
        <Back size={14} />
        {t(lang, "portfolio.browse")}
      </Link>

      <h1 className="mt-5 text-[22px] font-semibold text-white">
        {t(lang, portfolio.titleKey)}
      </h1>
      <p className="mt-1 text-[13px] text-zinc-500">
        {t(lang, portfolio.subtitleKey)}
      </p>

      <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#121214] p-5">
        <label className="text-[12px] font-medium text-zinc-400">
          {t(lang, "portfolio.amountLabel")}
        </label>
        <div className="relative mt-2">
          <input
            type="number"
            min={10}
            step="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-12 w-full rounded-xl border border-white/10 bg-[#09090b] pe-16 ps-4 font-mono text-[16px] text-white outline-none focus:border-brand-500/40"
          />
          <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-zinc-500">
            USDT
          </span>
        </div>
        <p className="mt-2 text-[11px] text-zinc-600">
          {t(lang, "portfolio.minAmount")}
        </p>

        {flash ? (
          <p className="mt-3 text-[13px] text-brand-400">{flash}</p>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          className="mt-5 h-11 w-full rounded-xl bg-brand-500 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-60"
        >
          {busy ? t(lang, "portfolio.submitting") : t(lang, "portfolio.confirm")}
        </button>
      </div>
    </div>
  );
}
