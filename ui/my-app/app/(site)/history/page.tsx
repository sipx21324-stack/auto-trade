'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import type { Position } from '@/lib/types';

const BACKEND_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000';

export default function HistoryPage() {
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'profit' | 'loss'>('all');

  useEffect(() => {
    const fetchPositions = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/positions`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('Failed to fetch positions');
        const data = (await res.json()) as Position[];
        setPositions(data.filter((p) => p.status === 'closed'));
      } catch (err) {
        setError('Failed to load trade history.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchPositions();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return positions;
    return positions.filter((p) => {
      const pnl = Number(p.realizedPnl ?? 0);
      return filter === 'profit' ? pnl >= 0 : pnl < 0;
    });
  }, [positions, filter]);

  const stats = useMemo(() => {
    const totalPnl = positions.reduce((sum, p) => sum + Number(p.realizedPnl ?? 0), 0);
    const wins = positions.filter((p) => Number(p.realizedPnl ?? 0) >= 0).length;
    const losses = positions.filter((p) => Number(p.realizedPnl ?? 0) < 0).length;
    const winRate = positions.length > 0 ? ((wins / positions.length) * 100).toFixed(1) : '0.0';
    return { totalPnl, wins, losses, winRate, total: positions.length };
  }, [positions]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      {/* Header */}
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Trade History
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Your closed positions and performance summary
        </p>
      </header>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Total Trades" value={stats.total} />
        <StatCard
          label="Win Rate"
          value={`${stats.winRate}%`}
          color={Number(stats.winRate) >= 50 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}
        />
        <StatCard label="Wins" value={stats.wins} color="text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Losses" value={stats.losses} color="text-rose-600 dark:text-rose-400" />
      </section>

      {/* Total PnL Banner */}
      {positions.length > 0 && (
        <div
          className={`flex items-center justify-between rounded-xl border px-5 py-4 ${
            stats.totalPnl >= 0
              ? 'border-emerald-500/20 bg-emerald-500/5 dark:border-emerald-500/10'
              : 'border-rose-500/20 bg-rose-500/5 dark:border-rose-500/10'
          }`}
        >
          <span className="text-sm font-medium text-zinc-600 dark:text-zinc-300">
            Total Realized P&L
          </span>
          <span
            className={`text-xl font-bold ${
              stats.totalPnl >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {stats.totalPnl >= 0 ? '+' : ''}$
            {stats.totalPnl.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        </div>
      )}

      {/* Filters */}
      <section className="flex items-center gap-2">
        {(['all', 'profit', 'loss'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${
              filter === f
                ? f === 'profit'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : f === 'loss'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-zinc-200 text-zinc-900 dark:bg-white/[.1] dark:text-zinc-50'
                : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/[.06] dark:hover:text-zinc-200'
            }`}
          >
            {f === 'all' ? 'All' : f === 'profit' ? 'Profitable' : 'Losses'}
          </button>
        ))}
      </section>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-20 text-zinc-400">
          <svg className="mr-2 h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm">Loading history...</span>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-20 text-zinc-400">
          <svg className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-sm">No closed trades yet</p>
          <Link
            href="/"
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-zinc-900"
          >
            Open a Trade
          </Link>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs uppercase tracking-wider text-zinc-400 dark:bg-white/[.03]">
              <tr>
                <th className="px-4 py-3 font-medium">Symbol</th>
                <th className="px-4 py-3 font-medium">Side</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Entry</th>
                <th className="px-4 py-3 font-medium">Close</th>
                <th className="px-4 py-3 font-medium">Leverage</th>
                <th className="px-4 py-3 font-medium">P&L</th>
                <th className="px-4 py-3 font-medium">Opened</th>
                <th className="px-4 py-3 font-medium">Closed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/[.06]">
              {filtered.map((pos) => {
                const pnl = Number(pos.realizedPnl ?? 0);
                const positive = pnl >= 0;
                return (
                  <tr
                    key={pos.id}
                    className="transition-colors hover:bg-zinc-50 dark:hover:bg-white/[.02]"
                  >
                    <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                      {pos.symbol.replace('_', '/').toUpperCase()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                          pos.side === 'long'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {pos.side.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                      {Number(pos.quantity)}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                      ${Number(pos.entryPrice).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                      {pos.closePrice ? `$${Number(pos.closePrice).toLocaleString()}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                      {pos.leverage}x
                    </td>
                    <td
                      className={`px-4 py-3 font-semibold ${
                        positive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {positive ? '+' : ''}$
                      {pnl.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-400">
                      {formatDateTime(pos.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-zinc-400">
                      {formatDateTime(pos.updatedAt)}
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
  color = 'text-zinc-900 dark:text-zinc-50',
}: {
  label: string;
  value: string | number;
  color?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-white/[.03]">
      <p className="text-xs font-medium text-zinc-400">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

function formatDateTime(ts: string) {
  return new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
