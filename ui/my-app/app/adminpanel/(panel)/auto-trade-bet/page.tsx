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
  status: string;
  signalId: number | null;
  message: string;
  createdAt: string;
}

const STATUS_FILTERS = ['ALL', 'PENDING', 'OPEN', 'WON', 'LOST', 'CANCELLED'] as const;

export default function AutoTradeBetPage() {
  const [bets, setBets] = useState<Bet[]>([]);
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
        // Refresh bets
        try {
          const refreshed = await api.get<Bet[]>('/bets');
          setBets(refreshed.data);
        } catch { /* silent */ }
      } else {
        setError(result.error ?? 'Failed to close all positions');
      }
      setClosingAll(false);
    });
  };

  useEffect(() => {
    const fetchBets = async () => {
      const url = '/bets';
      console.group('[AutoTradeBet] Fetching bets');
      console.log('URL:', url);
      console.log('Timestamp:', new Date().toISOString());

      try {
        const response = await api.get<Bet[]>(url);
        console.log('Response status:', response.status);
        console.log('Data length:', response.data?.length);
        console.log('Raw data:', JSON.stringify(response.data, null, 2));

        if (response.data && response.data.length > 0) {
          const first = response.data[0];
          console.log('First bet sample:', {
            id: first.id,
            userId: first.userId,
            betDirection: first.betDirection,
            status: first.status,
            signalId: first.signalId,
            entryPrice: first.entryPrice,
            message: first.message,
          });

          // Log status distribution
          const statusCounts = response.data.reduce((acc, b) => {
            acc[b.status] = (acc[b.status] || 0) + 1;
            return acc;
          }, {} as Record<string, number>);
          console.log('Status distribution:', statusCounts);

          // Log signalId distribution
          const signalIds = response.data
            .filter(b => b.signalId != null)
            .map(b => b.signalId);
          console.log('Signal IDs referenced:', [...new Set(signalIds)]);
        }

        setBets(response.data);
      } catch (err: any) {
        console.error('[AutoTradeBet] Error:', err.message);
        if (err.response) {
          console.error('Response status:', err.response.status);
          console.error('Response data:', err.response.data);
        }
        setError('Failed to fetch bets.');
      } finally {
        console.groupEnd();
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
    return { pending, open, won, lost, total: bets.length, totalWagered };
  }, [bets]);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      {/* Header */}
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Auto Trade Bets
          </h1>
          <p className="text-sm text-zinc-400">
            Track bets placed on next autotrade signal direction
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
      {/* Stats Cards */}
      <section className="grid gap-4 sm:grid-cols-6">
        <StatCard label="Total Bets" value={stats.total} color="text-zinc-50" />
        <StatCard
          label="Pending"
          value={stats.pending}
          color="text-amber-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <StatCard
          label="Open"
          value={stats.open}
          color="text-blue-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          }
        />
        <StatCard
          label="Won"
          value={stats.won}
          color="text-emerald-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <StatCard
          label="Lost"
          value={stats.lost}
          color="text-rose-400"
          icon={
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          }
        />
        <StatCard
          label="Total Wagered"
          value={`$${stats.totalWagered.toLocaleString()}`}
          color="text-indigo-400"
        />
      </section>

      {/* Filters */}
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

      {/* Content */}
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
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20.618 5.984A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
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
                <th className="px-4 py-3 font-medium">Entry Price</th>
                <th className="px-4 py-3 font-medium">Result Price</th>
                <th className="px-4 py-3 font-medium">P&L</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[.05]">
              {filteredBets.map((bet) => (
                <tr
                  key={bet.id}
                  className="transition-colors hover:bg-white/[.03]"
                >
                  <td className="px-4 py-3 font-medium text-zinc-200">
                    #{bet.id}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center rounded-md bg-white/[.06] px-2 py-0.5 text-xs font-medium text-zinc-300">
                      {bet.userId.length > 16 ? bet.userId.slice(0, 16) + '...' : bet.userId}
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
                    {bet.entryPrice ? `$${Number(bet.entryPrice).toLocaleString()}` : '—'}
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    {bet.resultPrice ? `$${Number(bet.resultPrice).toLocaleString()}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    {bet.pnlPercentage != null ? (
                      <span
                        className={`font-medium ${
                          Number(bet.pnlPercentage) >= 0 ? 'text-emerald-400' : 'text-rose-400'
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
                      <span className="text-xs text-zinc-500">{formatTime(bet.createdAt)}</span>
                    </div>
                  </td>
                </tr>
              ))}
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
  icon,
}: {
  label: string;
  value: string | number;
  color: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-5">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <div className="mt-2 flex items-center gap-2">
        {icon && <span className={color}>{icon}</span>}
        <span className={`text-2xl font-bold ${color}`}>{value}</span>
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
