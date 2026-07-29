"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api-client";
import type { Bet } from "@/lib/types";
import {
  getToobitFuturesBalance,
  getToobitFuturesPositions,
} from "@/app/adminpanel/(panel)/accounts/[accountId]/wallet-log/actions";

type ToobitPos = {
  symbol: string;
  side: string;
  position: number;
  avgPrice: number;
  markPrice: number;
  positionValue: number;
  unrealizedPnL: number;
  profitRate: number;
  margin: number;
  leverage: number;
};

type ToobitBal = {
  available: number;
  balance: number;
  positionMargin: number;
  unrealizedPnl: number;
};

type AdminBet = Bet & {
  userEmail?: string | null;
  userName?: string | null;
  exitReason?: string | null;
  closedAt?: string | null;
  realizedPnlUsd?: number | null;
  resultPrice?: number | null;
};

function fmtUsd(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : n > 0 ? "+" : "";
  return `${sign}$${abs.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function userNumericId(userId: string): number | null {
  const m = /^u:(\d+)$/.exec(userId);
  return m ? Number(m[1]) : null;
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function betSideKey(bet: AdminBet): "LONG" | "SHORT" {
  return bet.betDirection === "SELL" ? "SHORT" : "LONG";
}

/** Real exchange fill only — never show paper / orphan ledger rows as open. */
function isLiveToobitOpen(
  bet: AdminBet,
  liveSides: Set<string>,
): boolean {
  if (bet.status !== "OPEN") return false;
  if (bet.exchangeVenue !== "toobit") return false;
  if (!bet.exchangeOrderId) return false;
  if (!(Number(bet.exchangeContracts ?? 0) > 0)) return false;
  return liveSides.has(betSideKey(bet));
}

function toobitBetPnl(
  bet: AdminBet,
  posBySide: Map<string, ToobitPos>,
  contractsBySide: Map<string, number>,
): { usd: number | null; roePct: number | null; mark: number | null } {
  const side = betSideKey(bet);
  const contracts = Number(bet.exchangeContracts ?? 0);
  const mult = Number(bet.exchangeContractMult ?? 0.001) || 0.001;
  const entry = bet.entryPrice != null ? Number(bet.entryPrice) : NaN;
  const riskBudget = Number(bet.amount) || 0;
  const pos = posBySide.get(side);
  const sideTotal = contractsBySide.get(side) ?? 0;

  let usd: number | null = null;
  const mark: number | null =
    pos && pos.markPrice > 0 ? pos.markPrice : null;

  if (pos && contracts > 0 && sideTotal > 0) {
    usd = pos.unrealizedPnL * (contracts / sideTotal);
  } else if (
    Number.isFinite(entry) &&
    entry > 0 &&
    contracts > 0 &&
    mark != null &&
    mark > 0
  ) {
    const dir = side === "SHORT" ? -1 : 1;
    usd = (mark - entry) * contracts * mult * dir;
  }

  const roePct =
    usd != null && riskBudget > 0 ? (usd / riskBudget) * 100 : null;
  return { usd, roePct, mark };
}

export default function TradesPanel() {
  const [openBets, setOpenBets] = useState<AdminBet[]>([]);
  const [history, setHistory] = useState<AdminBet[]>([]);
  const [toobitPos, setToobitPos] = useState<ToobitPos[]>([]);
  const [toobitBal, setToobitBal] = useState<ToobitBal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const toobitPosRef = useRef<ToobitPos[]>([]);
  const inFlightRef = useRef(false);

  const loadToobit = useCallback(async () => {
    try {
      const [posRes, balRes] = await Promise.all([
        getToobitFuturesPositions("BTC-SWAP-USDT"),
        getToobitFuturesBalance(),
      ]);
      let positions: ToobitPos[] = toobitPosRef.current;
      if (posRes.ok && Array.isArray(posRes.data)) {
        positions = (posRes.data as ToobitPos[]).map((p) => ({
          ...p,
          position: Number(p.position),
          avgPrice: Number(p.avgPrice),
          markPrice: Number(p.markPrice),
          positionValue: Number(p.positionValue),
          unrealizedPnL: Number(p.unrealizedPnL),
          profitRate: Number(p.profitRate),
          margin: Number(p.margin),
          leverage: Number(p.leverage),
        }));
        toobitPosRef.current = positions;
        setToobitPos(positions);
      }
      if (balRes.ok && balRes.data) {
        const d = balRes.data as Record<string, number>;
        setToobitBal({
          available: Number(d.available ?? 0),
          balance: Number(d.balance ?? 0),
          positionMargin: Number(d.positionMargin ?? 0),
          unrealizedPnl: Number(d.unrealizedPnl ?? 0),
        });
      }
      return positions;
    } catch {
      return toobitPosRef.current;
    }
  }, []);

  const loadBets = useCallback(async (positions?: ToobitPos[]) => {
    try {
      const pos = positions ?? toobitPosRef.current;
      const liveSides = new Set(
        pos
          .filter((p) => Math.abs(Number(p.position) || 0) > 0)
          .map((p) => p.side.toUpperCase()),
      );

      const [openRes, allRes] = await Promise.all([
        api.get<AdminBet[]>("/bets/open"),
        api.get<AdminBet[]>("/bets"),
      ]);

      const openAll = Array.isArray(openRes.data) ? openRes.data : [];
      // Only opens that exist on Toobit right now (orderId + live side).
      setOpenBets(openAll.filter((b) => isLiveToobitOpen(b, liveSides)));

      const all = Array.isArray(allRes.data) ? allRes.data : [];
      setHistory(
        all
          .filter(
            (b) =>
              b.exchangeVenue === "toobit" &&
              (b.status === "WON" || b.status === "LOST") &&
              !!b.exchangeOrderId,
          )
          .slice(0, 80),
      );
      setError(null);
      setUpdatedAt(new Date());
    } catch {
      setError("Failed to load trades");
    } finally {
      setLoading(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const positions = await loadToobit();
      await loadBets(positions);
    } finally {
      inFlightRef.current = false;
    }
  }, [loadToobit, loadBets]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 8_000);
    return () => clearInterval(id);
    // Mount once — refresh identity is stable (refs + empty deps).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const posBySide = useMemo(() => {
    const m = new Map<string, ToobitPos>();
    for (const p of toobitPos) {
      if (Math.abs(p.position) > 0) m.set(p.side.toUpperCase(), p);
    }
    return m;
  }, [toobitPos]);

  const contractsBySide = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of openBets) {
      const side = betSideKey(b);
      const c = Number(b.exchangeContracts ?? 0);
      if (c > 0) m.set(side, (m.get(side) ?? 0) + c);
    }
    return m;
  }, [openBets]);

  const betPnlMap = useMemo(() => {
    const m = new Map<
      number,
      { usd: number | null; roePct: number | null; mark: number | null }
    >();
    for (const b of openBets) {
      m.set(b.id, toobitBetPnl(b, posBySide, contractsBySide));
    }
    return m;
  }, [openBets, posBySide, contractsBySide]);

  const stats = useMemo(() => {
    const fromPos = toobitPos.reduce(
      (s, p) => s + Number(p.unrealizedPnL || 0),
      0,
    );
    const fromBal =
      toobitBal != null && Number.isFinite(toobitBal.unrealizedPnl)
        ? toobitBal.unrealizedPnl
        : null;
    const openU = fromBal ?? fromPos;
    const toobitMark =
      toobitPos.find((p) => p.markPrice > 0)?.markPrice ?? null;
    const histPnl = history.reduce(
      (s, b) => s + (Number(b.realizedPnlUsd) || 0),
      0,
    );
    return {
      total: openBets.length,
      openU,
      toobitMark,
      histCount: history.length,
      histPnl,
      notional: openBets.reduce(
        (s, b) => s + Number(b.frozenAmount ?? b.amount ?? 0),
        0,
      ),
    };
  }, [openBets, toobitPos, toobitBal, history]);

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Trades
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Live Toobit opens only (must match exchange). Closed fills below.
            {updatedAt && (
              <span className="ms-2 text-zinc-600">
                · refreshed {updatedAt.toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/adminpanel/auto-subscriptions"
            className="rounded-lg border border-white/[.1] bg-white/[.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[.08]"
          >
            Subscriptions
          </Link>
          <button
            type="button"
            onClick={() => void refresh()}
            className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
          >
            Refresh
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Live Toobit opens"
          value={String(stats.total)}
          hint="Matched to exchange position"
        />
        <Kpi
          label="Mark (Toobit)"
          value={stats.toobitMark != null ? fmtPrice(stats.toobitMark) : "—"}
          hint="Futures mark from exchange"
        />
        <Kpi
          label="Unrealized (Toobit)"
          value={fmtUsd(stats.openU, 4)}
          hint="Exact exchange uPnL"
          tone={stats.openU >= 0 ? "up" : "down"}
        />
        <Kpi
          label="History realized"
          value={fmtUsd(stats.histPnl, 4)}
          hint={`${stats.histCount} closed Toobit fills`}
          tone={stats.histPnl >= 0 ? "up" : "down"}
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-sky-500/20 bg-sky-500/[.04]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/15 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-sky-200">
              Toobit master futures
            </h2>
            <p className="text-[11px] text-sky-200/60">
              Shared exchange wallet — source of truth for live opens
            </p>
          </div>
          {toobitBal && (
            <div className="flex flex-wrap gap-3 text-[11px] text-sky-100/80">
              <span>
                Avail{" "}
                <strong className="text-sky-50">
                  ${toobitBal.available.toFixed(4)}
                </strong>
              </span>
              <span>
                Margin{" "}
                <strong className="text-sky-50">
                  ${toobitBal.positionMargin.toFixed(4)}
                </strong>
              </span>
              <span
                className={
                  toobitBal.unrealizedPnl >= 0
                    ? "text-emerald-300"
                    : "text-rose-300"
                }
              >
                uPnL {fmtUsd(toobitBal.unrealizedPnl, 4)}
              </span>
            </div>
          )}
        </div>
        {toobitPos.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-zinc-500">
            No open Toobit futures position on master.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-black/20 text-[11px] uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Side</th>
                  <th className="px-4 py-2 font-medium">Size</th>
                  <th className="px-4 py-2 font-medium">Entry</th>
                  <th className="px-4 py-2 font-medium">Mark</th>
                  <th className="px-4 py-2 font-medium">Value</th>
                  <th className="px-4 py-2 font-medium">Margin</th>
                  <th className="px-4 py-2 font-medium">uPnL</th>
                  <th className="px-4 py-2 font-medium">ROE</th>
                </tr>
              </thead>
              <tbody>
                {toobitPos.map((p) => (
                  <tr
                    key={`${p.symbol}-${p.side}`}
                    className="border-t border-sky-500/10 text-zinc-200"
                  >
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          p.side.toUpperCase() === "LONG"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {p.side.toUpperCase()} {p.leverage}x
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {p.position} cts
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {fmtPrice(p.avgPrice)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {fmtPrice(p.markPrice)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      ${p.positionValue.toFixed(2)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      ${p.margin.toFixed(4)}
                    </td>
                    <td
                      className={`px-4 py-2.5 font-semibold tabular-nums ${
                        p.unrealizedPnL >= 0
                          ? "text-emerald-300"
                          : "text-rose-300"
                      }`}
                    >
                      {fmtUsd(p.unrealizedPnL, 4)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-zinc-400">
                      {(Number(p.profitRate) * 100).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-zinc-200">
          Live opens{" "}
          <span className="font-normal text-zinc-500">
            (exchange-matched only)
          </span>
        </h2>
        <div className="overflow-hidden rounded-xl border border-white/[.1]">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[.04] text-[11px] uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-3 font-medium">Bet</th>
                <th className="px-3 py-3 font-medium">Email / User</th>
                <th className="px-3 py-3 font-medium">Order</th>
                <th className="px-3 py-3 font-medium">Side</th>
                <th className="px-3 py-3 font-medium">Entry</th>
                <th className="px-3 py-3 font-medium">Size</th>
                <th className="px-3 py-3 font-medium">Toobit uPnL</th>
                <th className="px-3 py-3 font-medium">Signal</th>
                <th className="px-3 py-3 font-medium">Opened</th>
              </tr>
            </thead>
            <tbody>
              {loading && openBets.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    Loading…
                  </td>
                </tr>
              )}
              {!loading && openBets.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    No live Toobit opens. Orphan ledger rows are auto-settled.
                  </td>
                </tr>
              )}
              {openBets.map((b) => {
                const pnl = betPnlMap.get(b.id);
                const usd = pnl?.usd ?? null;
                const roePct = pnl?.roePct ?? null;
                const uid = userNumericId(b.userId);
                const contracts = Number(b.exchangeContracts ?? 0);
                return (
                  <tr
                    key={b.id}
                    className="border-t border-white/[.06] text-zinc-200 hover:bg-white/[.02]"
                  >
                    <td className="px-3 py-3 font-mono text-xs text-zinc-400">
                      #{b.id}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5">
                        {b.userEmail ? (
                          <a
                            href={`mailto:${b.userEmail}`}
                            className="text-sm font-medium text-zinc-100 hover:text-sky-300"
                          >
                            {b.userEmail}
                          </a>
                        ) : (
                          <span className="text-zinc-500">no email</span>
                        )}
                        <span className="text-[11px] text-zinc-500">
                          {b.userName ? `${b.userName} · ` : ""}
                          {uid != null ? b.userId : b.userId}
                        </span>
                        {b.accountId != null && (
                          <Link
                            href={`/adminpanel/accounts/${b.accountId}/wallet-log`}
                            className="text-[11px] text-zinc-500 hover:text-amber-300"
                          >
                            account #{b.accountId} → wallet
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[10px] text-sky-300/80">
                      {b.exchangeOrderId
                        ? String(b.exchangeOrderId).slice(0, 12) + "…"
                        : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          b.betDirection === "BUY"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {b.betDirection} {b.leverage}x
                      </span>
                      <div className="mt-0.5 text-[10px] text-zinc-500">
                        {b.resolution}m
                      </div>
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {fmtPrice(
                        b.entryPrice != null ? Number(b.entryPrice) : null,
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs tabular-nums text-zinc-300">
                      {contracts} cts
                      <div className="text-zinc-500">
                        {fmtUsd(Number(b.frozenAmount), 2).replace("+", "")}{" "}
                        margin
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div
                        className={`font-semibold tabular-nums ${
                          (usd ?? 0) >= 0
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }`}
                      >
                        {fmtUsd(usd, 4)}
                      </div>
                      {roePct != null && (
                        <div className="text-[10px] tabular-nums text-zinc-500">
                          {roePct >= 0 ? "+" : ""}
                          {roePct.toFixed(1)}% on risk
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-zinc-500">
                      {b.signalId != null ? `#${b.signalId}` : "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-500">
                      {timeAgo(b.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-zinc-200">
          Trade history{" "}
          <span className="font-normal text-zinc-500">
            (closed Toobit fills)
          </span>
        </h2>
        <div className="overflow-hidden rounded-xl border border-white/[.1]">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[.04] text-[11px] uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-3 py-3 font-medium">Bet</th>
                <th className="px-3 py-3 font-medium">Email / User</th>
                <th className="px-3 py-3 font-medium">Side</th>
                <th className="px-3 py-3 font-medium">Entry → Exit</th>
                <th className="px-3 py-3 font-medium">Realized</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-3 py-3 font-medium">Exit</th>
                <th className="px-3 py-3 font-medium">Closed</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-zinc-500"
                  >
                    No closed Toobit trades yet.
                  </td>
                </tr>
              )}
              {history.map((b) => {
                const pnl = Number(b.realizedPnlUsd);
                return (
                  <tr
                    key={b.id}
                    className="border-t border-white/[.06] text-zinc-200 hover:bg-white/[.02]"
                  >
                    <td className="px-3 py-3 font-mono text-xs text-zinc-400">
                      #{b.id}
                      <div className="text-[10px] text-zinc-600">
                        {b.exchangeOrderId
                          ? String(b.exchangeOrderId).slice(0, 10) + "…"
                          : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-col gap-0.5">
                        {b.userEmail ? (
                          <a
                            href={`mailto:${b.userEmail}`}
                            className="text-sm font-medium text-zinc-100 hover:text-sky-300"
                          >
                            {b.userEmail}
                          </a>
                        ) : (
                          <span className="text-zinc-500">no email</span>
                        )}
                        <span className="text-[11px] text-zinc-500">
                          {b.userName ? `${b.userName} · ` : ""}
                          {b.userId}
                        </span>
                        {b.accountId != null && (
                          <Link
                            href={`/adminpanel/accounts/${b.accountId}/wallet-log`}
                            className="text-[11px] text-zinc-500 hover:text-amber-300"
                          >
                            account #{b.accountId} → wallet
                          </Link>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                          b.betDirection === "BUY"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {b.betDirection}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs tabular-nums text-zinc-300">
                      {fmtPrice(
                        b.entryPrice != null ? Number(b.entryPrice) : null,
                      )}
                      <span className="text-zinc-600"> → </span>
                      {fmtPrice(
                        b.resultPrice != null ? Number(b.resultPrice) : null,
                      )}
                    </td>
                    <td
                      className={`px-3 py-3 font-semibold tabular-nums ${
                        pnl >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {fmtUsd(pnl, 4)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          b.status === "WON"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-[11px] text-zinc-500">
                      {b.exitReason ?? "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-500">
                      {b.closedAt ? timeAgo(b.closedAt) : timeAgo(b.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "up" | "down";
}) {
  return (
    <div className="rounded-xl border border-white/[.08] bg-white/[.03] px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div
        className={`mt-1 text-xl font-bold tabular-nums ${
          tone === "up"
            ? "text-emerald-300"
            : tone === "down"
              ? "text-rose-300"
              : "text-zinc-50"
        }`}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-zinc-600">{hint}</div>}
    </div>
  );
}
