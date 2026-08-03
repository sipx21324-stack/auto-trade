"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Users, X } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t, type Lang } from "@/lib/i18n/register";
import {
  PORTFOLIO_BASE_TOMAN,
  READY_PORTFOLIOS,
  projectedValue,
  type PortfolioBadge,
  type ReadyPortfolio,
} from "@/lib/ready-portfolios";

function fmtPct(n: number) {
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  })}%`;
}

function fmtToman(n: number, lang: Lang) {
  return n.toLocaleString(lang === "fa" || lang === "ar" ? "fa-IR" : undefined);
}

function pctTone(n: number) {
  if (n > 0) return "text-brand-400";
  if (n < 0) return "text-loss-500";
  return "text-zinc-300";
}

function badgeLabel(lang: Lang, badge: PortfolioBadge) {
  if (!badge) return null;
  const map: Record<Exclude<PortfolioBadge, null>, string> = {
    growth: "portfolio.badge.growth",
    popular: "portfolio.badge.popular",
    beginner: "portfolio.badge.beginner",
    recommended: "portfolio.badge.recommended",
  };
  return t(lang, map[badge]);
}

function badgeClass(badge: PortfolioBadge) {
  if (badge === "popular") return "bg-amber-500/20 text-amber-300";
  if (badge === "recommended") return "bg-cyan-500/20 text-cyan-300";
  if (badge === "beginner" || badge === "growth")
    return "bg-sky-500/20 text-sky-300";
  return "";
}

function AssetDot({
  color,
  symbol,
  dark,
}: {
  color: string;
  symbol: string;
  dark?: boolean;
}) {
  return (
    <span
      className={`inline-grid h-5 w-5 shrink-0 place-items-center rounded-full text-[9px] font-bold ${
        dark ? "text-white" : "text-[#09090b]"
      }`}
      style={{ backgroundColor: color === "#ffffff" ? "#3f3f46" : color }}
    >
      {symbol}
    </span>
  );
}

function PortfolioCard({
  p,
  lang,
  dir,
  onOpen,
}: {
  p: ReadyPortfolio;
  lang: Lang;
  dir: "rtl" | "ltr";
  onOpen: () => void;
}) {
  const badge = badgeLabel(lang, p.badge);
  const periods = [
    { v: p.returns.y3, k: "portfolio.ret.y3" },
    { v: p.returns.y1, k: "portfolio.ret.y1" },
    { v: p.returns.m6, k: "portfolio.ret.m6" },
    { v: p.returns.m3, k: "portfolio.ret.m3" },
  ];
  const Chevron = dir === "rtl" ? ChevronLeft : ChevronRight;

  return (
    <article className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#121214] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-white px-3 text-[12px] font-semibold text-[#09090b] transition hover:bg-zinc-200"
        >
          {t(lang, "portfolio.invest")}
          <Chevron size={14} strokeWidth={2.5} />
        </button>
        <div className="min-w-0 text-end">
          <div className="flex flex-wrap items-center justify-end gap-2">
            {badge ? (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${badgeClass(p.badge)}`}
              >
                {badge}
              </span>
            ) : null}
            <h2 className="text-[16px] font-semibold text-white sm:text-[17px]">
              {t(lang, p.titleKey)}
            </h2>
          </div>
          <p className="mt-1 text-[12px] leading-relaxed text-zinc-500">
            {t(lang, p.subtitleKey)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2 border-t border-white/[0.06] pt-4">
        {periods.map((row) => (
          <div key={row.k} className="min-w-0 text-center">
            <p
              className={`font-mono text-[13px] font-semibold tabular-nums sm:text-[14px] ${pctTone(row.v)}`}
            >
              {fmtPct(row.v)}
            </p>
            <p className="mt-1 text-[10px] leading-tight text-zinc-500">
              {t(lang, row.k)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-white/[0.06] pt-4">
        {p.assets.slice(0, 4).map((a) => (
          <div key={a.id} className="flex items-center gap-1.5">
            <AssetDot
              color={a.color}
              symbol={a.symbol}
              dark={a.color === "#1a1a1a" || a.color === "#23292f"}
            />
            <span className="text-[11px] text-zinc-400">
              {t(lang, a.nameKey)}
            </span>
          </div>
        ))}
        {p.assets.length > 4 ? (
          <span className="text-[11px] text-zinc-600">
            +{p.assets.length - 4}
          </span>
        ) : null}
      </div>
    </article>
  );
}

function DetailModal({
  p,
  lang,
  dir,
  onClose,
}: {
  p: ReadyPortfolio;
  lang: Lang;
  dir: "rtl" | "ltr";
  onClose: () => void;
}) {
  const rows = useMemo(
    () =>
      [
        { k: "portfolio.ago.m3", pct: p.returns.m3 },
        { k: "portfolio.ago.m6", pct: p.returns.m6 },
        { k: "portfolio.ago.y1", pct: p.returns.y1 },
        { k: "portfolio.ago.y3", pct: p.returns.y3 },
      ].map((r) => ({
        ...r,
        value: projectedValue(PORTFOLIO_BASE_TOMAN, r.pct),
      })),
    [p],
  );

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portfolio-detail-title"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/[0.1] bg-[#161618] shadow-2xl"
        dir={dir}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#161618]/95 px-4 py-3.5 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/5 hover:text-white"
            aria-label={t(lang, "portfolio.close")}
          >
            <X size={18} />
          </button>
          <h3
            id="portfolio-detail-title"
            className="text-[16px] font-semibold text-white"
          >
            {t(lang, p.titleKey)}
          </h3>
        </div>

        <div className="space-y-5 px-4 py-5">
          <div className="flex flex-wrap gap-2">
            {p.assets.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[12px] text-zinc-200"
              >
                <AssetDot
                  color={a.color}
                  symbol={a.symbol}
                  dark={a.color === "#1a1a1a" || a.color === "#23292f"}
                />
                {t(lang, a.nameKey)}
                <span className="font-mono tabular-nums text-zinc-500">
                  {a.weight}%
                </span>
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-white/[0.05] px-3 py-2.5 text-[12px] text-zinc-300">
            <Users size={15} className="shrink-0 text-zinc-500" />
            <span>
              {t(lang, "portfolio.investors")}{" "}
              <span className="font-semibold text-white">
                {p.investors.toLocaleString(
                  lang === "fa" || lang === "ar" ? "fa-IR" : undefined,
                )}
                +
              </span>
            </span>
          </div>

          <div>
            <p className="text-[13px] font-semibold text-white">
              {t(lang, "portfolio.trendTitle")}
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">
              {t(lang, "portfolio.trendHint").replace(
                "{amount}",
                fmtToman(PORTFOLIO_BASE_TOMAN, lang),
              )}
            </p>
            <ul className="mt-3 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] overflow-hidden">
              {rows.map((r) => (
                <li
                  key={r.k}
                  className="flex items-center justify-between gap-3 bg-[#121214] px-3 py-3 text-[12px]"
                >
                  <span className="text-zinc-400">{t(lang, r.k)}</span>
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-mono tabular-nums font-semibold ${pctTone(r.pct)}`}
                    >
                      {fmtPct(r.pct)}
                    </span>
                    <span className="min-w-[7.5rem] text-end font-mono tabular-nums text-zinc-200">
                      {fmtToman(r.value, lang)}{" "}
                      <span className="text-zinc-500">
                        {t(lang, "portfolio.toman")}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="sticky bottom-0 flex gap-2 border-t border-white/[0.06] bg-[#161618]/95 px-4 py-3.5 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-xl border border-white/10 bg-white/[0.04] text-[13px] font-semibold text-zinc-300 transition hover:bg-white/[0.07] hover:text-white"
          >
            {t(lang, "portfolio.back")}
          </button>
          <Link
            href={`/portfolios/invest?id=${encodeURIComponent(p.id)}`}
            className="grid h-11 flex-[1.4] place-items-center rounded-xl bg-brand-500 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400"
          >
            {t(lang, "portfolio.continue")}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PortfoliosClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [selected, setSelected] = useState<ReadyPortfolio | null>(null);
  const [showActive, setShowActive] = useState(false);

  return (
    <div className="w-full bg-[#09090b] text-zinc-200" dir={dir}>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] font-semibold tracking-tight text-white sm:text-[26px]">
            {t(lang, "portfolio.pageTitle")}
          </h1>
          <button
            type="button"
            onClick={() => setShowActive((v) => !v)}
            className={`h-10 rounded-full border px-4 text-[13px] font-medium transition ${
              showActive
                ? "border-brand-500/40 bg-brand-500/15 text-brand-300"
                : "border-white/12 bg-white/[0.04] text-zinc-300 hover:border-white/20 hover:text-white"
            }`}
          >
            {t(lang, "portfolio.myActive")}
          </button>
        </div>

        {showActive ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121214] px-5 py-16 text-center">
            <p className="text-[14px] text-zinc-400">
              {t(lang, "portfolio.noActive")}
            </p>
            <button
              type="button"
              onClick={() => setShowActive(false)}
              className="mt-4 text-[13px] font-medium text-brand-400 hover:text-brand-300"
            >
              {t(lang, "portfolio.browse")}
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {READY_PORTFOLIOS.map((p) => (
              <PortfolioCard
                key={p.id}
                p={p}
                lang={lang}
                dir={dir}
                onOpen={() => setSelected(p)}
              />
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <DetailModal
          p={selected}
          lang={lang}
          dir={dir}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  );
}
