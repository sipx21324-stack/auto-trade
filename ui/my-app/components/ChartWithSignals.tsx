"use client";

import { useState, useEffect, useCallback, useMemo, useTransition } from "react";
import Link from "next/link";
import {
  Bot,
  ChartCandlestick,
  ChevronDown,
  ChevronUp,
  History,
  Signal,
  Wallet,
  X,
} from "lucide-react";
import { api } from "@/lib/api-client";
import BtcChart from "./BtcChart";
import AutotradePanel from "./AutotradePanel";
import TradingTerminal, {
  type TerminalStats,
} from "./TradingTerminal";
import AIChatSidebar from "./AIChatSidebar";
import DashboardSidebar from "./DashboardSidebar";
import SupportChatWidget from "./SupportChatWidget";
import HealthStatus from "@/app/(site)/health-status";
import type { AutotradeSignal } from "@/lib/signals";
import type { Account } from "@/lib/types";
import {
  DEFAULT_MARKET_SYMBOL_ID,
  formatMarketPrice,
  resolveMarketSymbol,
} from "@/lib/market-symbols";
import { closeAllBets, getAnonymousUserId } from "@/lib/bets";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type MobileSheet = "desk" | "ai" | null;

/**
 * Chart-first trading desk.
 * One job: show the market large; signal + trade open together on demand.
 */
export default function ChartWithSignals({
  profile,
  accounts = [],
}: {
  profile?: import("@/lib/types").ProfileUser | null;
  accounts?: Account[];
}) {
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  /** Product lock: Bitcoin only */
  const chartSymbolId = DEFAULT_MARKET_SYMBOL_ID;
  const chartSymbol = resolveMarketSymbol(chartSymbolId);
  const [railOpen, setRailOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [termStats, setTermStats] = useState<TerminalStats>({
    openCount: 0,
    pendingCount: 0,
    unrealized: 0,
    exposure: 0,
    realized: 0,
  });
  const [closingAll, startCloseAll] = useTransition();
  const [aiOpen, setAiOpen] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>(null);
  const [isLg, setIsLg] = useState(false);
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;

  const handleSignalsLoaded = useCallback((loaded: AutotradeSignal[]) => {
    setSignals(loaded);
  }, []);

  const handleTermStats = useCallback((s: TerminalStats) => {
    setTermStats(s);
  }, []);

  const myUserId = useMemo(
    () => (profile ? `u:${profile.id}` : getAnonymousUserId()),
    [profile],
  );

  const handleCloseAll = () => {
    if (termStats.openCount <= 0) return;
    startCloseAll(async () => {
      try {
        await closeAllBets(myUserId);
      } catch {
        /* terminal will refresh on its poll */
      }
    });
  };

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsLg(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const fetchPrice = async () => {
      try {
        const res = await api.get(`/market/ticker/${chartSymbolId}`);
        const price = res.data?.price ? parseFloat(res.data.price) : null;
        if (price) setCurrentPrice(price);
      } catch {
        /* best-effort */
      }
    };
    setCurrentPrice(null);
    fetchPrice();
    const interval = setInterval(fetchPrice, 3000);
    return () => clearInterval(interval);
  }, [chartSymbolId]);

  const activeSignal = signals[0] ?? null;
  const chartTf = "5" as const;
  const signalDirection = activeSignal?.signalType;
  const desktopRailLive = isLg && railOpen;
  const needHiddenSignalLoader =
    !desktopRailLive && mobileSheet !== "desk";

  const closeMobile = () => setMobileSheet(null);

  const renderSignalColumn = () => (
    <section className="flex h-full min-h-0 w-full flex-col gap-2 overflow-y-auto scroll-thin p-2 sm:p-3">
      <div className="flex shrink-0 items-center gap-1.5 px-0.5">
        <Signal size={13} className="text-brand-400" />
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {t(lang, "chart.signal")}
        </h2>
      </div>
      <div className="min-h-[200px] flex-1">
        <AutotradePanel onSignalsLoaded={handleSignalsLoaded} />
      </div>
      <Link
        href={`/signals?tf=${chartTf}`}
        className="group flex shrink-0 items-center justify-between gap-2 rounded-xl border border-brand-500/25 bg-brand-500 px-3 py-2.5 text-[#09090b] shadow-[0_0_24px_-8px_rgb(4_172_121_/_0.4)] transition hover:bg-brand-400 hover:shadow-[0_0_28px_-6px_rgb(29_191_142_/_0.35)]"
        onClick={closeMobile}
      >
        <span className="flex items-center gap-2">
          <History size={15} className="shrink-0" />
          <span className="flex flex-col leading-tight">
            <span className="text-[12px] font-bold tracking-wide">
              {t(lang, "chart.signalHistory")}
            </span>
            <span className="text-[9px] font-medium opacity-70">
              {t(lang, "chart.signalHistorySub")}
            </span>
          </span>
        </span>
        <span
          className={`text-sm font-bold transition ${
            dir === "rtl"
              ? "group-hover:-translate-x-0.5"
              : "group-hover:translate-x-0.5"
          }`}
        >
          {dir === "rtl" ? "←" : "→"}
        </span>
      </Link>
    </section>
  );

  const renderTradeColumn = () => (
    <section className="flex h-full min-h-0 w-full flex-col gap-2 overflow-y-auto scroll-thin p-2 sm:p-3">
      <div className="flex shrink-0 items-center gap-1.5 px-0.5">
        <Wallet size={13} className="text-brand-400" />
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {t(lang, "chart.trade")}
        </h2>
      </div>
      <DashboardSidebar
        user={profile ?? null}
        accounts={accounts}
        embedded
      />
    </section>
  );

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      {/* ── Compact toolbar ─────────────────────────────────────── */}
      <header className="flex shrink-0 items-center gap-2 border-b border-border-subtle px-3 py-2 sm:gap-3 sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-sm font-semibold tracking-tight text-foreground sm:text-base">
              {chartSymbol.ticker}
            </h1>
            <span className="rounded-md border border-brand-500/20 bg-brand-500/10 px-1.5 py-0.5 text-[10px] font-bold text-brand-400">
              5m
            </span>
            <span className="hidden h-1 w-1 rounded-full bg-accent-500 sm:inline-block" aria-hidden />
          </div>
          {currentPrice != null && (
            <span className="tabular-nums text-sm font-medium text-foreground/90">
              ${formatMarketPrice(currentPrice, chartSymbol)}
            </span>
          )}
          {signalDirection && (
            <span
              className={`hidden rounded px-1.5 py-0.5 text-[10px] font-bold sm:inline ${
                signalDirection === "BUY"
                  ? "bg-profit-500/15 text-profit-500"
                  : "bg-loss-500/15 text-loss-500"
              }`}
            >
              {signalDirection}
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <HealthStatus compact />

          <Link
            href={`/signals?tf=${chartTf}`}
            className="hidden items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground sm:inline-flex"
            title={t(lang, "chart.historyTitle")}
          >
            <History size={14} />
            <span className="hidden lg:inline">{t(lang, "chart.history")}</span>
          </Link>

          <SupportChatWidget loggedIn={Boolean(profile)} variant="toolbar" />

          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            className={`hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition md:inline-flex ${
              aiOpen
                ? "bg-brand-500/15 text-brand-500"
                : "text-muted hover:bg-surface-sunken hover:text-foreground"
            }`}
            aria-pressed={aiOpen}
          >
            <Bot size={14} />
            <span className="hidden lg:inline">{t(lang, "chart.ai")}</span>
          </button>

          <button
            type="button"
            onClick={() => setRailOpen((v) => !v)}
            className={`hidden items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium transition lg:inline-flex ${
              railOpen
                ? "bg-brand-500/15 text-brand-500"
                : "text-muted hover:bg-surface-sunken hover:text-foreground"
            }`}
            aria-pressed={railOpen}
          >
            <Wallet size={14} />
            <span>
              {railOpen ? t(lang, "chart.hidePanel") : t(lang, "chart.tradePanel")}
            </span>
          </button>
        </div>
      </header>
    
      {/* ── Body: chart + optional rail ─────────────────────────── */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <BtcChart
              symbolId={chartSymbolId}
              signal={activeSignal}
              timeframe={chartTf}
            />

            <a
              href="https://sipx.ir"
              target="_blank"
              rel="noopener noreferrer"
              dir={dir}
              className="absolute bottom-[130px] left-[72px] z-20 max-w-[min(280px,calc(100%-5rem))] rounded-[7px] border border-brand-500/30 bg-surface/95 px-[5px] py-[5px] text-[11px] font-medium leading-snug text-brand-300 shadow-elevated backdrop-blur-sm transition hover:border-brand-400/50 hover:bg-surface-raised hover:text-brand-200"
            >
              {t(lang, "sipx.credit")}
            </a>
          </div>

          {/* Collapsible positions strip — summary always visible */}
          <div
            className={`shrink-0 border-t border-border-subtle bg-surface transition-[height] duration-200 ease-out ${
              terminalOpen ? "h-[min(42vh,320px)]" : "h-11"
            }`}
          >
            <div className="flex h-11 w-full items-center gap-2 border-b border-border-subtle/60 px-2 sm:gap-3 sm:px-3">
              <button
                type="button"
                onClick={() => setTerminalOpen((v) => !v)}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition hover:bg-surface-sunken/60"
                aria-expanded={terminalOpen}
              >
                <ChartCandlestick size={14} className="shrink-0 text-brand-400" />
                <span className="text-[12px] font-semibold text-foreground">
                  {t(lang, "chart.positions")}
                </span>
                <span
                  className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                    termStats.openCount > 0
                      ? "bg-brand-500/20 text-brand-300"
                      : "bg-surface-sunken text-muted"
                  }`}
                >
                  {termStats.openCount}
                </span>
                {termStats.pendingCount > 0 && (
                  <span className="hidden rounded-md bg-accent-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-accent-400 sm:inline">
                    {termStats.pendingCount} {t(lang, "chart.pending")}
                  </span>
                )}
                <span
                  className={`ms-1 truncate text-[12px] font-bold tabular-nums ${
                    termStats.openCount === 0
                      ? "text-muted"
                      : termStats.unrealized >= 0
                        ? "text-profit-500"
                        : "text-loss-500"
                  }`}
                >
                  {termStats.openCount === 0
                    ? "—"
                    : `${termStats.unrealized >= 0 ? "+" : ""}$${Math.abs(termStats.unrealized).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                <span className="ms-auto shrink-0 text-muted">
                  {terminalOpen ? (
                    <ChevronDown size={16} />
                  ) : (
                    <ChevronUp size={16} />
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCloseAll}
                disabled={closingAll || termStats.openCount === 0}
                className="shrink-0 rounded-md border border-loss-500/30 bg-loss-500/10 px-2.5 py-1.5 text-[10px] font-semibold text-loss-500 transition hover:bg-loss-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                title={t(lang, "chart.closeAllTitle")}
              >
                {closingAll ? t(lang, "chart.closing") : t(lang, "chart.closeAll")}
              </button>
            </div>

            <div
              className={
                terminalOpen
                  ? "h-[calc(100%-2.75rem)] overflow-hidden px-2 pb-2 sm:px-3"
                  : "h-0 overflow-hidden opacity-0"
              }
              aria-hidden={!terminalOpen}
            >
              <TradingTerminal
                currentPrice={currentPrice}
                profile={
                  profile ? { id: profile.id, role: profile.role } : null
                }
                compact
                onStatsChange={handleTermStats}
              />
            </div>
          </div>
        </div>

        {/* Desktop right rail — Signal | Trade side by side */}
        {desktopRailLive && (
          <aside className="flex w-[min(640px,46vw)] min-w-[520px] shrink-0 flex-col overflow-hidden border-l border-border-subtle bg-surface">
            <div className="flex shrink-0 items-center gap-2 border-b border-border-subtle px-3 py-2.5">
              <Signal size={14} className="text-brand-400" />
              <span className="text-[12px] font-semibold text-foreground">
                {t(lang, "chart.desk")}
              </span>
              <span className="text-[10px] text-muted">
                {t(lang, "chart.signalTrade")}
              </span>
            </div>
            <div className="flex min-h-0 flex-1 flex-row flex-nowrap items-stretch overflow-hidden">
              <div className="flex h-full w-1/2 min-w-0 flex-col border-r border-border-subtle">
                {renderSignalColumn()}
              </div>
              <div className="flex h-full w-1/2 min-w-0 flex-col">
                {renderTradeColumn()}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Keep one signal feed mounted when the visible panel is elsewhere */}
      {needHiddenSignalLoader && (
        <div className="sr-only" aria-hidden>
          <AutotradePanel onSignalsLoaded={handleSignalsLoaded} />
        </div>
      )}

      {/* Desktop AI drawer */}
      {aiOpen && (
        <div className="absolute inset-y-0 left-0 z-30 hidden w-[320px] flex-col border-r border-border-subtle bg-surface shadow-xl md:flex">
          <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2">
            <span className="text-xs font-semibold text-foreground">
              {t(lang, "chart.aiAnalysis")}
            </span>
            <button
              type="button"
              onClick={() => setAiOpen(false)}
              className="rounded-md p-1.5 text-muted transition hover:bg-surface-sunken hover:text-foreground"
              aria-label={t(lang, "chart.closeAi")}
            >
              <X size={16} />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <AIChatSidebar embedded />
          </div>
        </div>
      )}

      {/* Mobile bottom bar */}
      <nav className="flex shrink-0 items-center justify-around border-t border-border-subtle bg-surface px-1 py-1.5 lg:hidden">
        <button
          type="button"
          onClick={() =>
            setMobileSheet((cur) => (cur === "desk" ? null : "desk"))
          }
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition ${
            mobileSheet === "desk"
              ? "text-brand-500"
              : "text-muted hover:text-foreground"
          }`}
        >
          <Wallet size={18} />
          {t(lang, "chart.desk")}
        </button>
        <button
          type="button"
          onClick={() =>
            setMobileSheet((cur) => (cur === "ai" ? null : "ai"))
          }
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition ${
            mobileSheet === "ai"
              ? "text-brand-500"
              : "text-muted hover:text-foreground"
          }`}
        >
          <Bot size={18} />
          {t(lang, "chart.ai")}
        </button>
        <button
          type="button"
          onClick={() => {
            setMobileSheet(null);
            setTerminalOpen((v) => !v);
          }}
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition ${
            terminalOpen ? "text-brand-500" : "text-muted hover:text-foreground"
          }`}
        >
          <ChartCandlestick size={18} />
          {t(lang, "chart.positions")}
        </button>
      </nav>

      {/* Mobile sheet */}
      {mobileSheet && (
        <div className="absolute inset-0 z-40 flex flex-col justify-end lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            aria-label={t(lang, "chart.closePanel")}
            onClick={closeMobile}
          />
          <div className="relative flex max-h-[78vh] flex-col overflow-hidden rounded-t-2xl border-t border-border-subtle bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <span className="text-sm font-semibold text-foreground">
                {mobileSheet === "desk"
                  ? t(lang, "chart.signalTrade")
                  : t(lang, "chart.aiAnalysis")}
              </span>
              <button
                type="button"
                onClick={closeMobile}
                className="rounded-md p-1.5 text-muted hover:bg-surface-sunken hover:text-foreground"
                aria-label={t(lang, "chart.close")}
              >
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {mobileSheet === "desk" && (
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto scroll-thin p-2">
                  {renderSignalColumn()}
                  <div className="gold-rule shrink-0" aria-hidden />
                  {renderTradeColumn()}
                </div>
              )}
              {mobileSheet === "ai" && <AIChatSidebar embedded />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
