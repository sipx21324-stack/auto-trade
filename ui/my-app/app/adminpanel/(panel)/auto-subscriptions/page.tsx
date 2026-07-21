"use client";

import { useState, useEffect, useMemo, useTransition } from "react";
import { fetchAutoSubscriptions } from "./actions";

interface AutoSub {
  id: number;
  userId: string;
  accountId: number;
  resolution: string;
  amount: number;
  leverage: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

const STATUS_FILTERS = ["ALL", "ACTIVE", "PAUSED"] as const;

export default function AutoSubscriptionsPage() {
  const [subs, setSubs] = useState<AutoSub[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStatus, setActiveStatus] = useState<string>("ALL");
  const [, startTransition] = useTransition();

  useEffect(() => {
    const load = () => {
      startTransition(async () => {
        const res = await fetchAutoSubscriptions();
        if (res.error) {
          setError(res.error);
        } else {
          setError(null);
          setSubs(res.data);
        }
        setLoading(false);
      });
    };

    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, []);

  const filtered = useMemo(() => {
    if (activeStatus === "ALL") return subs;
    return subs.filter((s) => s.status === activeStatus);
  }, [subs, activeStatus]);

  const stats = useMemo(() => {
    const active = subs.filter((s) => s.status === "ACTIVE").length;
    const paused = subs.filter((s) => s.status === "PAUSED").length;
    const totalVolume = subs
      .filter((s) => s.status === "ACTIVE")
      .reduce((sum, s) => sum + Number(s.amount) * s.leverage, 0);
    return { active, paused, total: subs.length, totalVolume };
  }, [subs]);

  return (
    <main className="flex flex-1 flex-col gap-6 p-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Auto Subscriptions
        </h1>
        <p className="text-sm text-zinc-400">
          &quot;Start on Auto&quot; requests — users auto-trading on every signal
        </p>
      </header>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-4">
        <StatCard label="Total" value={stats.total} color="text-zinc-50" />
        <StatCard label="Active" value={stats.active} color="text-emerald-400" />
        <StatCard label="Paused" value={stats.paused} color="text-zinc-500" />
        <StatCard
          label="Active Exposure"
          value={`$${stats.totalVolume.toLocaleString()}`}
          color="text-indigo-400"
        />
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-xl border border-white/[.08] bg-white/[.03] p-1">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setActiveStatus(status)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-all ${
                activeStatus === status
                  ? status === "ACTIVE"
                    ? "bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30"
                    : status === "PAUSED"
                      ? "bg-zinc-500/20 text-zinc-400 ring-1 ring-zinc-500/30"
                      : "bg-white/[.08] text-zinc-200"
                  : "text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200"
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
            <span className="text-sm">Loading subscriptions…</span>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-20 text-zinc-500">
          <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <p className="text-sm">No auto subscriptions found</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[.08] bg-white/[.02]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-white/[.08] text-xs uppercase tracking-wider text-zinc-500">
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Account</th>
                <th className="px-4 py-3 font-medium">TF</th>
                <th className="px-4 py-3 font-medium">Amount</th>
                <th className="px-4 py-3 font-medium">Leverage</th>
                <th className="px-4 py-3 font-medium">Exposure</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[.05]">
              {filtered.map((sub) => (
                <tr key={sub.id} className="transition-colors hover:bg-white/[.03]">
                  <td className="px-4 py-3 font-medium text-zinc-200">#{sub.id}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center rounded-md bg-white/[.06] px-2 py-0.5 text-xs font-medium text-zinc-300">
                      {sub.userId}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">#{sub.accountId}</td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-400">
                      {sub.resolution}m
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-zinc-200">
                    ${Number(sub.amount).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center rounded-md bg-indigo-500/10 px-2 py-0.5 text-xs font-semibold text-indigo-400 ring-1 ring-indigo-500/20">
                      {sub.leverage}x
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium text-zinc-200">
                    ${(Number(sub.amount) * sub.leverage).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                        sub.status === "ACTIVE"
                          ? "bg-emerald-500/10 text-emerald-400"
                          : "bg-zinc-500/10 text-zinc-400"
                      }`}
                    >
                      {sub.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-zinc-400">
                    <div className="flex flex-col">
                      <span>{new Date(sub.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                      <span className="text-xs text-zinc-500">
                        {new Date(sub.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}
                      </span>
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

function StatCard({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-5">
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <span className={`mt-2 block text-2xl font-bold ${color}`}>{value}</span>
    </div>
  );
}
