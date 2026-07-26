'use client';

import { useState, useEffect, useMemo, useTransition } from 'react';
import { api } from '@/lib/api-client';
import { closeAllPositions } from './actions';

interface Bet {
  id: number;
  userId: string;
  betDirection: string;
  amount: number;
  leverage: number | null;
  frozenAmount: number | null;
  resolution: string | null;
  entryPrice: number | null;
  resultPrice: number | null;
  pnlPercentage: number | null;
  realizedPnlUsd: number | null;
  exitReason: string | null;
  closedAt: string | null;
  status: string;
  signalId: number | null;
  message: string;
  createdAt: string;
}

type PnlSummary = {
  totalBets: number;
  totalRealizedPnlUsd: number;
  users: Array<{
    userId: string;
    totalBets: number;
    won: number;
    lost: number;
    cancelled: number;
    open: number;
    pending: number;
    realizedPnlUsd: number;
    openNotional: number;
    totalWagered: number;
  }>;
};

const STATUS_FILTERS = ['ALL', 'PENDING', 'OPEN', 'WON', 'LOST', 'CANCELLED'] as const;

function realizedOf(bet: Bet): number | null {
  if (bet.realizedPnlUsd != null && Number.isFinite(Number(bet.realizedPnlUsd))) {
    return Number(bet.realizedPnlUsd);
  }
  if (
    (bet.status === 'WON' || bet.status === 'LOST') &&
    bet.pnlPercentage != null
  ) {
    return (
      Number(bet.frozenAmount ?? bet.amount) *
      (Number(bet.pnlPercentage) / 100)
    );
  }
  return null;
}

export default function AutoTradeBetPage() {
  const [bets, setBets] = useState<Bet[]>([]);
  const [pnlSummary, setPnlSummary] = useState<PnlSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState<string>('ALL');
  const [closingAll, setClosingAll] = useState(false);
  const [closeResult, setCloseResult] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const handleCloseAll = () => {
    if (!confirm('Close ALL open and pending positions across all users? This cannot be undone.')) return;
    setClosingAll(true);
    setError(null);
    setCloseResult(null);
    startTransition(async () => {
      const result = await closeAllPositions();
      if (result.ok) {
        setCloseResult(`Closed ${result.closed} open position(s), cancelled ${result.cancelled} pending bet(s).`);
        try {
          const refreshed = await api.get<Bet[]>('/bets');
          setBets(refreshed.data);
          const sum = await api.get<PnlSummary>('/bets/admin/pnl-summary');
          setPnlSummary(sum.data);
        } catch { /* silent */ }
      } else {
        setError(result.error ?? 'Failed to close all positions');
      }
      setClosingAll(false);
    });
  };

  useEffect(() => {
    const fetchBets = async () => {
      try {
        const [response, sum] = await Promise.all([
          api.get<Bet[]>('/bets'),
          api.get<PnlSummary>('/bets/admin/pnl-summary').catch(() => null),
        ]);
        setBets(response.data);
        if (sum?.data) setPnlSummary(sum.data);
      } catch (err: any) {
        setError('Failed to fetch bets.');
      } finally {
        setLoading(false);
      }
    };

    setLoading(true);
    setError(null);
    fetchBets();
    const interval = setInterval(fetchBets, 10000);
    return () => clearInterval(interval);
  }, []);

  const filteredBets = useMemo(() => {
    if (activeStatus === 'ALL') return bets;
    return bets.filter((b) => b.status === activeStatus);
  }, [bets, activeStatus]);

  const stats = useMemo(() => {
    const pending = bets.filter((b) => b.status === 'PENDING').length;
    const open = bets.filter((b) => b.status === 'OPEN').length;
    const won = bets.filter((b) => b.status === 'WON').length;
    const lost = bets.filter((b) => b.status === 'LOST').length;
    const totalWagered = bets.reduce((sum, b) => sum + Number(b.amount), 0);
    const realized = bets.reduce((sum, b) => {
      const p = realizedOf(b);
      return sum + (p ?? 0);
    }, 0);
    return {
      pending,
      open,
      won,
      lost,
      total: bets.length,
      totalWagered,
      realized,
    };
  }, [bets]);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Auto Trade Bets
          </h1>
          <p className="text-sm text-zinc-400">
            Per-user accounting — early manual closes settle individually with
            their own realized PnL.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <button
            type="button"
            onClick={handleCloseAll}
            disabled={closingAll || (stats.pending === 0 && stats.open === 0)}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {closingAll ? 'Closing…' : 'Close All Positions'}
          </button>
          {closeResult && (
            <span className="text-xs text-emerald-400">{closeResult}</span>
          )}
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-3 lg:grid-cols-7">
        <StatCard label="Total Bets" value={stats.total} color="text-zinc-50" />
        <StatCard label="Pending" value={stats.pending} color="text-amber-400" />
        <StatCard label="Open" value={stats.open} color="text-blue-400" />
        <StatCard label="Won" value={stats.won} color="text-emerald-400" />
        <StatCard label="Lost" value={stats.lost} color="text-rose-400" />
        <StatCard
          label="Total Wagered"
          value={`$${stats.totalWagered.toLocaleString()}`}
          color="text-indigo-400"
        />
        <StatCard
          label="Realized PnL"
          value={`${stats.realized >= 0 ? '+' : ''}$${stats.realized.toFixed(2)}`}
          color={stats.realized >= 0 ? 'text-emerald-400' : 'text-rose-400'}
        />
      </section>

      {/* Per-user PnL */}
      <section className="rounded-xl border border-white/[.08] bg-white/[.02] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-200">
            PnL by user
          </h2>
          <span className="text-[11px] text-zinc-500">
            {pnlSummary
              ? `${pnlSummary.users.length} users · total ${pnlSummary.totalRealizedPnlUsd >= 0 ? '+' : ''}$${pnlSummary.totalRealizedPnlUsd.toFixed(2)}`
              : '—'}
          </span>
        </div>
        {!pnlSummary || pnlSummary.users.length === 0 ? (
          <p className="text-xs text-zinc-500">No settled user PnL yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-zinc-500">
                <tr className="border-b border-white/[.06]">
                  <th className="py-2 pr-3 font-medium">User</th>
                  <th className="py-2 pr-3 font-medium">Bets</th>
                  <th className="py-2 pr-3 font-medium">W/L</th>
                  <th className="py-2 pr-3 font-medium">Open</th>
                  <th className="py-2 pr-3 font-medium">Open notional</th>
                  <th className="py-2 pr-3 font-medium">Wagered</th>
                  <th className="py-2 font-medium">Realized PnL</th>
                </tr>
              </thead>
              <tbody>
                {pnlSummary.users.map((u) => (
                  <tr
                    key={u.userId}
                    className="border-b border-white/[.04] text-zinc-300"
                  >
                    <td className="py-2 pr-3 font-mono text-[11px]">
                      {u.userId.length > 20
                        ? u.userId.slice(0, 20) + '…'
                        : u.userId}
                    </td>
                    <td className="py-2 pr-3">{u.totalBets}</td>
                    <td className="py-2 pr-3">
                      <span className="text-emerald-400">{u.won}</span>
                      {' / '}
                      <span className="text-rose-400">{u.lost}</span>
                    </td>
                    <td className="py-2 pr-3 text-blue-400">
                      {u.open}
                      {u.pending > 0 ? (
                        <span className="text-amber-400">
                          {' '}
                          (+{u.pending}p)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      ${u.openNotional.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      ${u.totalWagered.toLocaleString()}
                    </td>
                    <td
                      className={`py-2 font-mono font-semibold ${
                        u.realizedPnlUsd >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {u.realizedPnlUsd >= 0 ? '+' : ''}
                      ${u.realizedPnlUsd.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-xl border border-white/[.08] bg-white/[.03] p-1">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              onClick={() => setActiveStatus(status)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeStatus === status
                  ? status === 'WON'
                    ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30'
                    : status === 'LOST'
                      ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30'
                      : status === 'OPEN'
                        ? 'bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30'
                        : status === 'CANCELLED'
                          ? 'bg-zinc-500/20 text-zinc-400 ring-1 ring-zinc-500/30'
                          : status === 'PENDING'
                            ? 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30'
                            : 'bg-white/[.08] text-zinc-200'
                  : 'text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <div className="flex items-center gap-3 text-zinc-400">
            <svg className="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            <span className="text-sm">Loading bets...</span>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      ) : filteredBets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-zinc-500">
          <p className="text-sm">No bets found</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[.08] bg-white/[.02]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.08] text-xs uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Leverage</th>
                <th className="px-4 py-3 font-medium">Frozen</th>
                <th className="px-4 py-3 font-medium">TF</th>
                <th className="px-4 py-3 font-medium">Direction</th>
                <th className="px-4 py-3 font-medium">Entry</th>
                <th className="px-4 py-3 font-medium">Exit</th>
                <th className="px-4 py-3 font-medium">P&L %</th>
                <th className="px-4 py-3 font-medium">PnL $</th>
                <th className="px-4 py-3 font-medium">Exit reason</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[.05]">
              {filteredBets.map((bet) => {
                const usd = realizedOf(bet);
                return (
                  <tr
                    key={bet.id}
                    className="transition-colors hover:bg-white/[.03]"
                  >
                    <td className="px-4 py-3 font-medium text-zinc-200">
                      #{bet.id}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-md bg-white/[.06] px-2 py-0.5 text-xs font-medium text-zinc-300">
                        {bet.userId.length > 16
                          ? bet.userId.slice(0, 16) + '...'
                          : bet.userId}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-200">
                      ${Number(bet.amount).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-md bg-indigo-500/10 px-2 py-0.5 text-xs font-semibold text-indigo-400 ring-1 ring-indigo-500/20">
                        {bet.leverage ?? 1}x
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      ${Number(bet.frozenAmount ?? bet.amount).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-zinc-500/15 px-1.5 py-0.5 text-[10px] font-bold text-zinc-400">
                        {bet.resolution ?? '30'}m
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold ${
                          bet.betDirection === 'BUY'
                            ? 'bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20'
                            : bet.betDirection === 'SELL'
                              ? 'bg-rose-500/10 text-rose-400 ring-1 ring-rose-500/20'
                              : 'bg-white/[.06] text-zinc-300'
                        }`}
                      >
                        {bet.betDirection}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      {bet.entryPrice
                        ? `$${Number(bet.entryPrice).toLocaleString()}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      {bet.resultPrice
                        ? `$${Number(bet.resultPrice).toLocaleString()}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {bet.pnlPercentage != null ? (
                        <span
                          className={`font-medium ${
                            Number(bet.pnlPercentage) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {Number(bet.pnlPercentage) >= 0 ? '+' : ''}
                          {Number(bet.pnlPercentage).toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {usd != null ? (
                        <span
                          className={`font-mono text-xs font-semibold ${
                            usd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {usd >= 0 ? '+' : ''}
                          ${usd.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-zinc-500">
                      {bet.exitReason ?? '—'}
                      {bet.closedAt && (
                        <div className="text-[10px] text-zinc-600">
                          {formatTime(bet.closedAt)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                          bet.status === 'WON'
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : bet.status === 'LOST'
                              ? 'bg-rose-500/10 text-rose-400'
                              : bet.status === 'OPEN'
                                ? 'bg-blue-500/10 text-blue-400'
                                : bet.status === 'CANCELLED'
                                  ? 'bg-zinc-500/10 text-zinc-400'
                                  : 'bg-amber-500/10 text-amber-400'
                        }`}
                      >
                        {bet.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      <div className="flex flex-col">
                        <span>{formatDate(bet.createdAt)}</span>
                        <span className="text-xs text-zinc-500">
                          {formatTime(bet.createdAt)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-4">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <div className="mt-2">
        <span className={`text-xl font-bold ${color}`}>{value}</span>
      </div>
    </div>
  );
}

function formatDate(ts: string) {
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTime(ts: string) {
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
