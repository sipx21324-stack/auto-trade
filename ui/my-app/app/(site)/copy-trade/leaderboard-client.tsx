"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, Users } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";
import { api } from "@/lib/api-client";
import CopyAllocateModal from "@/components/CopyAllocateModal";

export type Leader = {
  requestId: number;
  accountId: number;
  userId: number;
  name: string;
  balance: number;
  currency: string;
  openPositions: number;
  fundedAt: string;
  roiPct: number;
  cumulativeProfit: number;
  totalTrades: number;
  winRate: number;
  currentCopiers: number;
  maxCopiers: number;
};

const RANK_THEME = {
  1: {
    ring: "ring-amber-400/80",
    bg: "from-amber-500/30 via-amber-500/5 to-transparent",
    badge: "bg-amber-400 text-[#09090b]",
    height: "min-h-[280px] sm:min-h-[300px]",
  },
  2: {
    ring: "ring-zinc-300/70",
    bg: "from-zinc-400/25 via-zinc-400/5 to-transparent",
    badge: "bg-zinc-300 text-[#09090b]",
    height: "min-h-[240px] sm:min-h-[260px]",
  },
  3: {
    ring: "ring-orange-400/70",
    bg: "from-orange-500/25 via-orange-500/5 to-transparent",
    badge: "bg-orange-400 text-[#09090b]",
    height: "min-h-[240px] sm:min-h-[260px]",
  },
} as const;

function PodiumCard({
  leader,
  place,
  onCopy,
  lang,
}: {
  leader: Leader;
  place: 1 | 2 | 3;
  onCopy: (l: Leader) => void;
  lang: Parameters<typeof t>[0];
}) {
  const theme = RANK_THEME[place];
  const initials = leader.name.slice(0, 2).toUpperCase();
  return (
    <div
      className={`relative flex flex-col items-center rounded-2xl bg-gradient-to-b ${theme.bg} px-3 pb-5 pt-6 ring-1 ring-white/10 ${theme.height}`}
    >
      <Link
        href={`/copy-trade/trader/${leader.accountId}`}
        className="flex flex-col items-center"
      >
        <span
          className={`relative grid place-items-center rounded-full bg-white/10 font-bold text-white ring-2 ${theme.ring} ${
            place === 1 ? "h-20 w-20 text-lg" : "h-16 w-16 text-sm"
          }`}
        >
          {initials}
          <span
            className={`absolute -bottom-2 grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${theme.badge}`}
          >
            {place}
          </span>
        </span>
        <p className="mt-4 max-w-[9rem] truncate text-center text-[15px] font-semibold text-white">
          {leader.name}
        </p>
        <p className="mt-1 font-mono text-[18px] font-semibold text-brand-400">
          {leader.roiPct.toFixed(2)}%
        </p>
        <p className="mt-0.5 text-[11px] text-zinc-500">
          {leader.currentCopiers}/{leader.maxCopiers} · {leader.totalTrades}{" "}
          {t(lang, "copy.trades")}
        </p>
      </Link>
      <button
        type="button"
        onClick={() => onCopy(leader)}
        className="mt-4 h-9 min-w-[6.5rem] rounded-lg bg-brand-500 px-4 text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400"
      >
        {t(lang, "copy.copyBtn")}
      </button>
    </div>
  );
}

export default function LeaderboardClient() {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [allocLead, setAllocLead] = useState<Leader | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api.get<Leader[]>("/copy-trade/leaders");
      if (Array.isArray(res.data)) setLeaders(res.data);
    } catch {
      /* keep */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function onCopy(leader: Leader) {
    setAllocLead(leader);
  }

  const top3 = leaders.slice(0, 3);
  const rest = leaders.slice(3);

  return (
    <div className="relative w-full bg-[#09090b] text-zinc-200" dir={dir}>
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_50%_-10%,rgba(4,172,121,0.18),transparent_55%)]" />
        </div>
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-10 pt-10 sm:px-8 sm:pt-12 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-400">
                <Trophy size={14} />
                {t(lang, "nav.copyLeaderboard")}
              </p>
              <h1 className="mt-3 font-[family-name:var(--font-display)] text-[clamp(1.6rem,4vw,2.4rem)] font-semibold tracking-tight text-white">
                {t(lang, "copy.boardTitle")}
              </h1>
              <p className="mt-2 max-w-xl text-[14px] text-zinc-400">
                {t(lang, "copy.boardSub")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/copy-trade/history"
                className="inline-flex rounded-lg border border-white/14 bg-white/[0.03] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-brand-400/40"
              >
                {t(lang, "copy.historyLink")}
              </Link>
              <Link
                href="/copy-trade/become"
                className="inline-flex rounded-lg border border-white/14 bg-white/[0.03] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:border-brand-400/40 hover:bg-brand-500/10"
              >
                {t(lang, "nav.copyBeLead")}
              </Link>
            </div>
          </div>

          {leaders.length === 0 ? (
            <p className="mt-12 border-y border-white/[0.06] py-12 text-center text-[14px] text-zinc-500">
              {t(lang, "copy.leadersEmpty")}
            </p>
          ) : (
            <>
              <div className="mt-10 grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
                {top3[1] ? (
                  <PodiumCard
                    leader={top3[1]}
                    place={2}
                    onCopy={onCopy}
                    lang={lang}
                  />
                ) : (
                  <div />
                )}
                {top3[0] ? (
                  <PodiumCard
                    leader={top3[0]}
                    place={1}
                    onCopy={onCopy}
                    lang={lang}
                  />
                ) : (
                  <div />
                )}
                {top3[2] ? (
                  <PodiumCard
                    leader={top3[2]}
                    place={3}
                    onCopy={onCopy}
                    lang={lang}
                  />
                ) : (
                  <div />
                )}
              </div>

              {rest.length > 0 && (
                <ul className="mt-10 divide-y divide-white/[0.06] border-y border-white/[0.06]">
                  {rest.map((leader, i) => {
                    const rank = i + 4;
                    const initials = leader.name.slice(0, 2).toUpperCase();
                    return (
                      <li
                        key={leader.accountId}
                        className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-6 font-mono text-[12px] tabular-nums text-zinc-500">
                            {rank}
                          </span>
                          <Link
                            href={`/copy-trade/trader/${leader.accountId}`}
                            className="flex items-center gap-3"
                          >
                            <span className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-[12px] font-bold text-white">
                              {initials}
                            </span>
                            <div>
                              <p className="text-[15px] font-semibold text-white">
                                {leader.name}
                              </p>
                              <p className="text-[12px] text-zinc-500">
                                {leader.currentCopiers}/{leader.maxCopiers} ·{" "}
                                {t(lang, "copy.winRate")}{" "}
                                {Number(leader.winRate ?? 0).toFixed(1)}%
                              </p>
                            </div>
                          </Link>
                        </div>
                        <div className="flex items-center gap-5 ps-9 sm:ps-0">
                          <div className="text-end">
                            <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                              {t(lang, "copy.roi")}
                            </p>
                            <p className="font-mono text-[18px] font-semibold tabular-nums text-brand-400">
                              {Number(leader.roiPct ?? 0).toFixed(2)}%
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onCopy(leader)}
                            className="h-10 min-w-[6rem] rounded-lg bg-brand-500 px-4 text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400"
                          >
                            {t(lang, "copy.copyBtn")}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </section>

      {allocLead && (
        <CopyAllocateModal
          open={!!allocLead}
          onClose={() => setAllocLead(null)}
          leadAccountId={allocLead.accountId}
          leadName={allocLead.name}
          onDone={() => void load()}
        />
      )}
    </div>
  );
}
