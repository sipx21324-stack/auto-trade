"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Headphones } from "lucide-react";
import {
  fetchAdminTickets,
  fetchSupportUnread,
  type SupportTicket,
} from "@/lib/support";

const FILTERS = ["ALL", "OPEN", "PENDING", "CLOSED"] as const;

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("ALL");
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, summary] = await Promise.all([
        fetchAdminTickets(filter),
        fetchSupportUnread(),
      ]);
      setTickets(list);
      setUnread(summary.unread);
      setError(null);
    } catch (err) {
      setError((err as Error).message ?? "Failed to load tickets");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    void load();
    const id = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(id);
  }, [load]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-50">
            <Headphones size={22} className="text-amber-400" />
            Support
          </h1>
          <p className="text-sm text-zinc-400">
            Live chat &amp; tickets
            {unread > 0 ? (
              <span className="ms-2 rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300">
                {unread} unread
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                filter === f
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-zinc-400 hover:bg-white/[.06] hover:text-zinc-200"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-xl border border-white/[.1]">
        <table className="w-full text-left text-sm">
          <thead className="bg-white/[.04] text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Subject</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Unread</th>
              <th className="px-4 py-3 font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {loading && tickets.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && tickets.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                  No tickets yet.
                </td>
              </tr>
            )}
            {tickets.map((t) => (
              <tr
                key={t.id}
                className="border-t border-white/[.06] text-zinc-200 transition hover:bg-white/[.03]"
              >
                <td className="px-4 py-3">
                  <Link
                    href={`/adminpanel/support/${t.id}`}
                    className="font-medium text-amber-300 hover:underline"
                  >
                    #{t.id}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-zinc-50">
                    {t.user?.name ?? `User #${t.userId}`}
                  </div>
                  <div className="text-xs text-zinc-500">{t.user?.email}</div>
                </td>
                <td className="px-4 py-3 max-w-[220px] truncate">{t.subject}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      t.status === "OPEN"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : t.status === "PENDING"
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-zinc-500/20 text-zinc-400"
                    }`}
                  >
                    {t.status}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {t.unreadByAdmin > 0 ? (
                    <span className="font-semibold text-rose-300">
                      {t.unreadByAdmin}
                    </span>
                  ) : (
                    <span className="text-zinc-600">0</span>
                  )}
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {t.lastMessageAt
                    ? new Date(t.lastMessageAt).toLocaleString()
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
