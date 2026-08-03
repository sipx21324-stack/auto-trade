"use client";

import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import {
  fetchActiveBets,
  fetchOpenBets,
  fetchMyBets,
  getAnonymousUserId,
  cancelBet,
  closeBet,
} from "@/lib/bets";
import { useSignalEvents } from "@/lib/useSignalEvents";
import { useLivePrice } from "@/lib/useLivePrice";
import type { Bet } from "@/lib/types";

type Tab = "positions" | "pending" | "history";

export type TerminalProfile = {
  id: number;
  role?: { name: string; slug: string } | null;
} | null;

export type TerminalStats = {
  openCount: number;
  pendingCount: number;
  unrealized: number;
  exposure: number;
  realized: number;
};

/** Matches backend closeAssociatedBets / resolvePayout math.
 * frozenAmount = position notional; pnl% = price move (no extra leverage multiply).
 * roePct = return on risk budget (amount) when amount is set.
 */
export function computePositionPnl(
  bet: Bet,
  markPrice: number | null,
): { pricePct: number | null; roePct: number | null; usd: number | null } {
  const entry = bet.entryPrice != null ? Number(bet.entryPrice) : null;
  const leverage = Math.max(1, Number(bet.leverage) || 1);
  const riskBudget = Number(bet.amount) || 0;
  const notional =
    bet.frozenAmount != null
      ? Number(bet.frozenAmount)
      : riskBudget * leverage;
  const contracts = Number(bet.exchangeContracts ?? 0);
  const mult = Number(bet.exchangeContractMult ?? 0.001);
  const isToobit =
    bet.exchangeVenue === "toobit" && contracts > 0 && mult > 0;

  if (bet.status === "WON" || bet.status === "LOST") {
    if (
      bet.realizedPnlUsd != null &&
      Number.isFinite(Number(bet.realizedPnlUsd))
    ) {
      const usd = Number(bet.realizedPnlUsd);
      const pricePct =
        bet.pnlPercentage != null
          ? Number(bet.pnlPercentage)
          : notional > 0
            ? (usd / notional) * 100
            : null;
      const roePct =
        riskBudget > 0
          ? (usd / riskBudget) * 100
          : pricePct != null
            ? pricePct * leverage
            : null;
      return { pricePct, roePct, usd };
    }
    const pricePct =
      bet.pnlPercentage != null ? Number(bet.pnlPercentage) : null;
    if (pricePct == null) return { pricePct: null, roePct: null, usd: null };
    const usd = (pricePct / 100) * notional;
    const roePct =
      riskBudget > 0 ? (usd / riskBudget) * 100 : pricePct * leverage;
    return { pricePct, roePct, usd };
  }

  if (!entry || entry <= 0 || markPrice == null || markPrice <= 0) {
    return { pricePct: null, roePct: null, usd: null };
  }

  const dir = bet.betDirection === "SELL" ? -1 : 1;

  // Toobit linear swap: PnL = (mark − entry) × contracts × multiplier.
  // Subtract a small open-fee haircut so displayed uPnL sits slightly under
  // the exchange figure (taker ≈ 4 bps on notional).
  if (isToobit) {
    const rawUsd = (markPrice - entry) * contracts * mult * dir;
    const notionalLive = Math.abs(contracts * mult * entry);
    const feeHaircut = notionalLive * 0.0004;
    const usd = rawUsd - feeHaircut;
    const pricePct = ((markPrice - entry) / entry) * 100 * dir;
    const roePct =
      riskBudget > 0 ? (usd / riskBudget) * 100 : pricePct * leverage;
    return { pricePct, roePct, usd };
  }

  const pricePct = ((markPrice - entry) / entry) * 100 * dir;
  const usd = (pricePct / 100) * notional;
  const roePct =
    riskBudget > 0 ? (usd / riskBudget) * 100 : pricePct * leverage;
  return { pricePct, roePct, usd };
}

function fmtUsd(n: number, digits = 2): string {
  const abs = Math.abs(n);
  return `${n < 0 ? "-" : n > 0 ? "+" : ""}$${abs.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function fmtPrice(n: number): string {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function TradingTerminal({
  currentPrice: priceProp,
  profile,
  accountId = null,
  compact = false,
  onStatsChange,
}: {
  currentPrice?: number | null;
  profile?: TerminalProfile;
  /** When set, only show bets for this trading account (demo/real scope). */
  accountId?: number | null;
  /** Hide verbose title chrome when nested in dashboard strip */
  compact?: boolean;
  onStatsChange?: (stats: TerminalStats) => void;
}) {
  const livePrice = useLivePrice();
  const markPrice = livePrice ?? priceProp ?? null;

  const [tab, setTab] = useState<Tab>("positions");
  const [pendingBets, setPendingBets] = useState<Bet[]>([]);
  const [openBets, setOpenBets] = useState<Bet[]>([]);
  const [historyBets, setHistoryBets] = useState<Bet[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { betOpeneds, confirmedSignals } = useSignalEvents();

  const myUserId = useMemo(
    () => (profile ? `u:${profile.id}` : getAnonymousUserId()),
    [profile],
  );

  const scopeAccount = useCallback(
    (list: Bet[]) => {
      if (accountId == null) return list;
      return list.filter(
        (b) => b.accountId == null || b.accountId === accountId,
      );
    },
    [accountId],
  );

  const loadOpen = useCallback(async () => {
    try {
      const [pending, open] = await Promise.all([
        fetchActiveBets(myUserId),
        fetchOpenBets(myUserId),
      ]);
      setPendingBets(scopeAccount(pending));
      setOpenBets(scopeAccount(open));
    } catch (err) {
      console.error("Failed to fetch positions:", err);
    }
  }, [myUserId, scopeAccount]);

  const loadHistory = useCallback(async () => {
    try {
      const all = await fetchMyBets(myUserId);
      setHistoryBets(
        scopeAccount(all)
          .filter((b) => ["WON", "LOST", "CANCELLED"].includes(b.status))
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          ),
      );
    } catch (err) {
      console.error("Failed to fetch history:", err);
    }
  }, [myUserId, scopeAccount]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      await Promise.all([loadOpen(), loadHistory()]);
      if (!cancelled) setLoading(false);
    })();
    const interval = setInterval(() => {
      loadOpen();
      loadHistory();
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loadOpen, loadHistory]);

  const eventTick = betOpeneds.length + confirmedSignals.length;
  const eventTickRef = useRef(0);
  useEffect(() => {
    if (eventTick > eventTickRef.current) {
      eventTickRef.current = eventTick;
      loadOpen();
      loadHistory();
    }
  }, [eventTick, loadOpen, loadHistory]);

  const handleCancel = async (betId: number) => {
    setActionLoading(betId);
    setError(null);
    try {
      await cancelBet(betId);
      await loadOpen();
    } catch {
      setError("Could not cancel order.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleClose = async (betId: number, targetUserId: string) => {
    setActionLoading(betId);
    setError(null);
    try {
      await closeBet(betId, targetUserId);
      await Promise.all([loadOpen(), loadHistory()]);
    } catch {
      setError("Could not close position.");
    } finally {
      setActionLoading(null);
    }
  };


  const stats = useMemo(() => {
    let unrealized = 0;
    let exposure = 0;
    let winners = 0;
    for (const b of openBets) {
      const { usd } = computePositionPnl(b, markPrice);
      if (usd != null) {
        unrealized += usd;
        if (usd >= 0) winners += 1;
      }
      exposure +=
        b.frozenAmount != null
          ? Number(b.frozenAmount)
          : Number(b.amount) * Math.max(1, b.leverage || 1);
    }

    const closed = historyBets.filter((b) => b.status === "WON" || b.status === "LOST");
    const wins = closed.filter((b) => b.status === "WON").length;
    const realized = closed.reduce((sum, b) => {
      const { usd } = computePositionPnl(b, null);
      return sum + (usd ?? 0);
    }, 0);

    return {
      openCount: openBets.length,
      pendingCount: pendingBets.length,
      unrealized,
      exposure,
      realized,
      winRate: closed.length ? (wins / closed.length) * 100 : null,
      openWinners: winners,
    };
  }, [openBets, pendingBets, historyBets, markPrice]);

  useEffect(() => {
    onStatsChange?.({
      openCount: stats.openCount,
      pendingCount: stats.pendingCount,
      unrealized: stats.unrealized,
      exposure: stats.exposure,
      realized: stats.realized,
    });
  }, [
    stats.openCount,
    stats.pendingCount,
    stats.unrealized,
    stats.exposure,
    stats.realized,
    onStatsChange,
  ]);

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "positions", label: "Positions", count: stats.openCount },
    { id: "pending", label: "Pending", count: stats.pendingCount },
    { id: "history", label: "History", count: historyBets.length },
  ];

  return (
    <section
      className={`flex h-full flex-col overflow-hidden border border-border-subtle bg-surface ${
        compact ? "min-h-0 rounded-lg" : "min-h-[280px] rounded-xl"
      }`}
    >
      {/* ── Title bar ───────────────────────────────────────────── */}
      <header
        className={`flex flex-wrap items-center gap-2 border-b border-border-subtle ${
          compact ? "px-2.5 py-1.5" : "gap-3 px-4 py-2.5"
        }`}
      >
        {!compact && (
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-md bg-brand-500/15 text-[10px] font-black text-brand-500">
              TX
            </span>
            <div>
              <h2 className="text-xs font-semibold tracking-wide text-foreground">
                Trading Terminal
              </h2>
              <p className="text-[10px] text-muted">BTC/USDT · Live mark</p>
            </div>
          </div>
        )}

        <div className={`flex flex-wrap items-center gap-3 ${compact ? "" : "ml-auto gap-4"}`}>
          <Metric
            label="Mark"
            value={markPrice != null ? `$${fmtPrice(markPrice)}` : "—"}
            mono
          />
          <Metric
            label="Unrealized"
            value={fmtUsd(stats.unrealized)}
            tone={stats.unrealized >= 0 ? "profit" : "loss"}
            mono
          />
          {!compact && (
            <>
              <Metric
                label="Exposure"
                value={`$${stats.exposure.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                mono
              />
              <Metric
                label="Realized"
                value={fmtUsd(stats.realized)}
                tone={stats.realized >= 0 ? "profit" : "loss"}
                mono
              />
              {stats.winRate != null && (
                <Metric label="Win rate" value={`${stats.winRate.toFixed(0)}%`} mono />
              )}
            </>
          )}
        </div>
      </header>

      {/* ── Tabs ────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 border-b border-border-subtle px-3 pt-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative rounded-t-md px-3 py-1.5 text-[11px] font-semibold transition ${
              tab === t.id
                ? "bg-surface-sunken text-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            {t.label}
            {t.count > 0 && (
              <span className="ml-1.5 inline-flex min-w-[1.1rem] justify-center rounded bg-brand-500/15 px-1 text-[9px] font-bold tabular-nums text-brand-500">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="mx-3 mt-2 rounded-md border border-loss-500/20 bg-loss-500/10 px-3 py-1.5 text-[11px] text-loss-500">
          {error}
        </div>
      )}

      {/* ── Body ────────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        {loading ? (
          <div className="flex h-32 items-center justify-center text-[11px] text-muted">
            Loading book…
          </div>
        ) : tab === "positions" ? (
          <PositionsTable
            bets={openBets}
            markPrice={markPrice}
            myUserId={myUserId}
            isAdmin={false}
            actionLoading={actionLoading}
            onClose={handleClose}
          />
        ) : tab === "pending" ? (
          <PendingTable
            bets={pendingBets}
            myUserId={myUserId}
            isAdmin={false}
            actionLoading={actionLoading}
            onCancel={handleCancel}
          />
        ) : (
          <HistoryTable bets={historyBets} />
        )}
      </div>
    </section>
  );
}

function Metric({
  label,
  value,
  tone,
  mono,
}: {
  label: string;
  value: string;
  tone?: "profit" | "loss";
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-[9px] font-medium uppercase tracking-wider text-muted">
        {label}
      </span>
      <span
        className={`text-[12px] font-semibold ${mono ? "tabular-nums" : ""} ${
          tone === "profit"
            ? "text-profit-500"
            : tone === "loss"
              ? "text-loss-500"
              : "text-foreground"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function PositionsTable({
  bets,
  markPrice,
  myUserId,
  isAdmin,
  actionLoading,
  onClose,
}: {
  bets: Bet[];
  markPrice: number | null;
  myUserId: string;
  isAdmin: boolean;
  actionLoading: number | null;
  onClose: (id: number, userId: string) => void;
}) {
  if (bets.length === 0) {
    return (
      <EmptyState
        title="No open positions"
        subtitle="Positions open when a confirmed signal fills your order or auto-subscription."
      />
    );
  }

  return (
    <table className="w-full min-w-[720px] border-collapse text-left text-[11px]">
      <thead className="sticky top-0 z-10 bg-surface-sunken/95 backdrop-blur">
        <tr className="border-b border-border-subtle text-[9px] uppercase tracking-wider text-muted">
          <Th>Symbol</Th>
          <Th>Side</Th>
          <Th>TF</Th>
          <Th align="right">Size</Th>
          <Th align="right">Lev</Th>
          <Th align="right">Entry</Th>
          <Th align="right">Mark</Th>
          <Th align="right">ROE</Th>
          <Th align="right">PnL</Th>
          <Th align="right">Margin</Th>
          <Th align="right"> </Th>
        </tr>
      </thead>
      <tbody>
        {bets.map((bet) => {
          const { roePct, usd } = computePositionPnl(bet, markPrice);
          const isBuy = bet.betDirection === "BUY";
          const lev = Math.max(1, bet.leverage || 1);
          const margin =
            bet.frozenAmount != null
              ? Number(bet.frozenAmount)
              : Number(bet.amount) * lev;
          const owned = bet.userId === myUserId || isAdmin;
          const profit = (roePct ?? 0) >= 0;
          // amount = 1R risk budget → ROE ≥ 100% means price RR reached 1:1
          const atOneToOne = (roePct ?? 0) >= 100;

          return (
            <tr
              key={bet.id}
              className="border-b border-border-subtle/60 transition-colors hover:bg-white/[.02]"
            >
              <Td>
                <span className="font-semibold text-foreground">BTCUSDT</span>
                <span className="mt-0.5 block text-[9px] text-muted">
                  #{bet.id}
                  {bet.signalId ? ` · sig ${bet.signalId}` : ""}
                </span>
              </Td>
              <Td>
                <SidePill side={bet.betDirection} />
              </Td>
              <Td>
                <span className="text-[10px] text-muted">—</span>
              </Td>
              <Td align="right" mono>
                ${Number(bet.amount).toLocaleString()}
              </Td>
              <Td align="right" mono>
                {lev}x
              </Td>
              <Td align="right" mono>
                {bet.entryPrice != null ? fmtPrice(Number(bet.entryPrice)) : "—"}
              </Td>
              <Td align="right" mono>
                {markPrice != null ? fmtPrice(markPrice) : "—"}
              </Td>
              <Td align="right" mono>
                {roePct != null ? (
                  <span className={profit ? "text-profit-500" : "text-loss-500"}>
                    {profit ? "+" : ""}
                    {roePct.toFixed(2)}%
                  </span>
                ) : (
                  "—"
                )}
              </Td>
              <Td align="right" mono>
                {usd != null ? (
                  <span
                    className={`font-bold ${profit ? "text-profit-500" : "text-loss-500"}`}
                  >
                    {fmtUsd(usd)}
                  </span>
                ) : (
                  "—"
                )}
              </Td>
              <Td align="right" mono className="text-muted">
                ${margin.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </Td>
              <Td align="right">
                {owned && (
                  <button
                    type="button"
                    disabled={actionLoading === bet.id}
                    onClick={() => onClose(bet.id, bet.userId)}
                    title={
                      atOneToOne
                        ? "Risk:Reward 1:1 reached — consider closing"
                        : "Close position"
                    }
                    className={`rounded-md px-3 py-1.5 text-[11px] font-black tracking-wide shadow-sm ring-1 transition disabled:opacity-50 ${
                      atOneToOne
                        ? "close-btn-rr-blink bg-profit-500 text-white ring-profit-500/60 hover:bg-profit-500/90"
                        : isBuy
                          ? "bg-loss-500 text-white ring-loss-500/50 hover:bg-loss-500/90"
                          : "bg-profit-500 text-white ring-profit-500/50 hover:bg-profit-500/90"
                    }`}
                  >
                    {actionLoading === bet.id
                      ? "…"
                      : atOneToOne
                        ? "بستن دستی معامله · ۱:۱"
                        : "بستن دستی معامله"}
                  </button>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PendingTable({
  bets,
  myUserId,
  isAdmin,
  actionLoading,
  onCancel,
}: {
  bets: Bet[];
  myUserId: string;
  isAdmin: boolean;
  actionLoading: number | null;
  onCancel: (id: number) => void;
}) {
  if (bets.length === 0) {
    return (
      <EmptyState
        title="No pending orders"
        subtitle="Pending bets wait for the next confirmed signal on their timeframe."
      />
    );
  }

  return (
    <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
      <thead className="sticky top-0 z-10 bg-surface-sunken/95 backdrop-blur">
        <tr className="border-b border-border-subtle text-[9px] uppercase tracking-wider text-muted">
          <Th>Order</Th>
          <Th>Side</Th>
          <Th>TF</Th>
          <Th align="right">Size</Th>
          <Th align="right">Lev</Th>
          <Th align="right">Margin</Th>
          <Th>Placed</Th>
          <Th align="right"> </Th>
        </tr>
      </thead>
      <tbody>
        {bets.map((bet) => {
          const lev = Math.max(1, bet.leverage || 1);
          const margin =
            bet.frozenAmount != null
              ? Number(bet.frozenAmount)
              : Number(bet.amount) * lev;
          const owned = bet.userId === myUserId || isAdmin;
          return (
            <tr
              key={bet.id}
              className="border-b border-border-subtle/60 hover:bg-white/[.02]"
            >
              <Td>
                <span className="font-semibold text-foreground">#{bet.id}</span>
                <span className="mt-0.5 block text-[9px] text-amber-400">
                  Waiting for signal
                </span>
              </Td>
              <Td>
                <SidePill side={bet.betDirection} />
              </Td>
              <Td>
                <span className="text-[10px] text-muted">—</span>
              </Td>
              <Td align="right" mono>
                ${Number(bet.amount).toLocaleString()}
              </Td>
              <Td align="right" mono>
                {lev}x
              </Td>
              <Td align="right" mono>
                ${margin.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </Td>
              <Td className="text-muted">{fmtTime(bet.createdAt)}</Td>
              <Td align="right">
                {owned && (
                  <button
                    type="button"
                    disabled={actionLoading === bet.id}
                    onClick={() => onCancel(bet.id)}
                    className="rounded bg-loss-500/10 px-2 py-1 text-[10px] font-bold text-loss-500 hover:bg-loss-500/20 disabled:opacity-50"
                  >
                    {actionLoading === bet.id ? "…" : "Cancel"}
                  </button>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function HistoryTable({ bets }: { bets: Bet[] }) {
  if (bets.length === 0) {
    return (
      <EmptyState
        title="No trade history"
        subtitle="Closed and cancelled positions will appear here."
      />
    );
  }

  return (
    <table className="w-full min-w-[720px] border-collapse text-left text-[11px]">
      <thead className="sticky top-0 z-10 bg-surface-sunken/95 backdrop-blur">
        <tr className="border-b border-border-subtle text-[9px] uppercase tracking-wider text-muted">
          <Th>Trade</Th>
          <Th>Side</Th>
          <Th>Signal</Th>
          <Th align="right">Size</Th>
          <Th align="right">Entry</Th>
          <Th align="right">Exit</Th>
          <Th align="right">ROE</Th>
          <Th align="right">PnL</Th>
          <Th>Status</Th>
          <Th>Time</Th>
        </tr>
      </thead>
      <tbody>
        {bets.map((bet) => {
          const { roePct, usd } = computePositionPnl(bet, null);
          const profit = (roePct ?? 0) >= 0;
          const statusTone =
            bet.status === "WON"
              ? "text-profit-500 bg-profit-500/10"
              : bet.status === "LOST"
                ? "text-loss-500 bg-loss-500/10"
                : "text-muted bg-muted/10";
          const signalLabel = formatBetSignalLabel(bet);
          const isManual =
            bet.exitReason === "manual_close" ||
            bet.exitReason === "close_all" ||
            /manual|CLOSED by manual|close-all|close_all/i.test(
              bet.message ?? "",
            );

          return (
            <tr
              key={bet.id}
              className="border-b border-border-subtle/60 hover:bg-white/[.02]"
            >
              <Td>
                <span className="font-semibold text-foreground">#{bet.id}</span>
                {bet.signalId != null && (
                  <span className="mt-0.5 block text-[9px] text-muted">
                    sig {bet.signalId}
                  </span>
                )}
              </Td>
              <Td>
                <SidePill side={bet.betDirection} />
              </Td>
              <Td>
                <span
                  className={`text-[10px] font-semibold leading-snug ${
                    isManual ? "text-amber-400" : "text-muted"
                  }`}
                >
                  {signalLabel}
                </span>
              </Td>
              <Td align="right" mono>
                ${Number(bet.amount).toLocaleString()}
              </Td>
              <Td align="right" mono>
                {bet.entryPrice != null ? fmtPrice(Number(bet.entryPrice)) : "—"}
              </Td>
              <Td align="right" mono>
                {bet.resultPrice != null
                  ? fmtPrice(Number(bet.resultPrice))
                  : "—"}
              </Td>
              <Td align="right" mono>
                {roePct != null ? (
                  <span className={profit ? "text-profit-500" : "text-loss-500"}>
                    {profit ? "+" : ""}
                    {roePct.toFixed(2)}%
                  </span>
                ) : (
                  "—"
                )}
              </Td>
              <Td align="right" mono>
                {usd != null ? (
                  <span
                    className={`font-bold ${profit ? "text-profit-500" : "text-loss-500"}`}
                  >
                    {fmtUsd(usd)}
                  </span>
                ) : (
                  "—"
                )}
              </Td>
              <Td>
                <span
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${statusTone}`}
                >
                  {bet.status}
                </span>
              </Td>
              <Td className="text-muted">{fmtTime(bet.createdAt)}</Td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** History «Signal» column — manual closes show a clear Persian label. */
function formatBetSignalLabel(bet: Bet): string {
  const reason = bet.exitReason ?? "";
  if (reason === "manual_close" || reason === "close_all") {
    return "بستن دستی معامله";
  }
  if (reason === "cancelled") return "لغو شده";
  if (reason === "signal") {
    return bet.signalId != null ? `سیگنال #${bet.signalId}` : "خروج با سیگنال";
  }
  if (reason === "reconcile_orphan") return "تسویه سیستم";
  if (bet.message) {
    if (/manual|CLOSED by manual|close-all|close_all/i.test(bet.message)) {
      return "بستن دستی معامله";
    }
    if (/STOP LOSS|SL/i.test(bet.message)) return "استاپ لاس";
    if (/signal|FLIP/i.test(bet.message)) {
      return bet.signalId != null ? `سیگنال #${bet.signalId}` : "خروج با سیگنال";
    }
  }
  if (bet.signalId != null) return `سیگنال #${bet.signalId}`;
  return "—";
}

function SidePill({ side }: { side: string }) {
  if (side === "AUTO") {
    return (
      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
        AUTO
      </span>
    );
  }
  const buy = side === "BUY";
  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
        buy
          ? "bg-profit-500/15 text-profit-500"
          : "bg-loss-500/15 text-loss-500"
      }`}
    >
      {side}
    </span>
  );
}

function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex h-36 flex-col items-center justify-center gap-1 px-6 text-center">
      <p className="text-[12px] font-medium text-foreground/80">{title}</p>
      <p className="max-w-sm text-[10px] text-muted">{subtitle}</p>
    </div>
  );
}

function Th({
  children,
  align,
}: {
  children?: ReactNode;
  align?: "right";
}) {
  return (
    <th
      className={`px-3 py-2 font-medium ${align === "right" ? "text-right" : "text-left"}`}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  align,
  mono,
  className = "",
}: {
  children?: ReactNode;
  align?: "right";
  mono?: boolean;
  className?: string;
}) {
  return (
    <td
      className={`px-3 py-2.5 align-middle ${align === "right" ? "text-right" : "text-left"} ${
        mono ? "tabular-nums" : ""
      } ${className}`}
    >
      {children}
    </td>
  );
}
