"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Headphones, Landmark } from "lucide-react";
import { api } from "@/lib/api-client";
import type { FundingPlanId } from "@/lib/funding-plans";

type FundingRow = {
  id: number;
  userId: number;
  planId: FundingPlanId;
  status: string;
  entryFee: string;
  capital: string;
  createdAt: string;
  user: { id: number; name: string; email: string } | null;
};

type SupportRow = {
  id: number;
  userId: number;
  subject: string;
  status: string;
  unreadByAdmin: number;
  lastMessageAt: string;
  user: { id: number; name: string; email: string } | null;
};

type Props = {
  adminName: string;
  adminEmail: string;
  roleName: string;
  canFunding: boolean;
  canSupport: boolean;
};

function fmtWhen(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function AdminDashboardClient({
  adminName,
  adminEmail,
  roleName,
  canFunding,
  canSupport,
}: Props) {
  const [funding, setFunding] = useState<FundingRow[]>([]);
  const [support, setSupport] = useState<SupportRow[]>([]);
  const [fundingPending, setFundingPending] = useState(0);
  const [supportUnread, setSupportUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tasks: Promise<void>[] = [];

      if (canFunding) {
        tasks.push(
          (async () => {
            const [list, sum] = await Promise.all([
              api.get<FundingRow[]>("/funding/admin", {
                params: { status: "pending" },
              }),
              api.get<{ pending?: number }>("/funding/admin/summary"),
            ]);
            setFunding(Array.isArray(list.data) ? list.data.slice(0, 8) : []);
            setFundingPending(Number(sum.data?.pending ?? 0) || 0);
          })(),
        );
      }

      if (canSupport) {
        tasks.push(
          (async () => {
            const [list, unread] = await Promise.all([
              api.get<SupportRow[]>("/support/admin/tickets", {
                params: { status: "ALL" },
              }),
              api.get<{ unread?: number }>("/support/unread"),
            ]);
            const rows = Array.isArray(list.data) ? list.data : [];
            setSupport(
              rows
                .filter((t) => Number(t.unreadByAdmin) > 0)
                .slice(0, 8),
            );
            setSupportUnread(Number(unread.data?.unread ?? 0) || 0);
          })(),
        );
      }

      await Promise.all(tasks);
    } catch {
      /* keep last */
    } finally {
      setLoading(false);
    }
  }, [canFunding, canSupport]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(t);
  }, [load]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Admin Dashboard
          </h1>
          <p className="text-sm text-zinc-400">
            Signed in as {adminName} ({adminEmail})
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-white/[.12] px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/[.05]"
        >
          Refresh
        </button>
      </header>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
          <p className="text-sm text-zinc-400">Role</p>
          <p className="mt-1 text-lg font-semibold text-zinc-50">{roleName}</p>
        </div>
        {canFunding ? (
          <Link
            href="/adminpanel/funding"
            className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-5 transition hover:bg-amber-500/[0.1]"
          >
            <p className="flex items-center gap-2 text-sm text-amber-200/80">
              <Landmark size={14} />
              Pending funding
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-200">
              {fundingPending}
            </p>
          </Link>
        ) : (
          <div className="rounded-xl border border-white/[.1] bg-white/[.03] p-5">
            <p className="text-sm text-zinc-400">Status</p>
            <p className="mt-1 text-lg font-semibold text-emerald-400">
              Authenticated
            </p>
          </div>
        )}
        {canSupport ? (
          <Link
            href="/adminpanel/support"
            className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-5 transition hover:bg-violet-500/[0.1]"
          >
            <p className="flex items-center gap-2 text-sm text-violet-200/80">
              <Headphones size={14} />
              Support unread
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-violet-200">
              {supportUnread}
            </p>
          </Link>
        ) : null}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {canFunding ? (
          <section className="overflow-hidden rounded-xl border border-white/[.1] bg-[#111114]">
            <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="relative">
                  New funding requests
                  {fundingPending > 0 ? (
                    <span className="absolute -end-3 -top-0.5 h-2 w-2 rounded-full bg-[#f6465d]" />
                  ) : null}
                </span>
              </h2>
              <Link
                href="/adminpanel/funding"
                className="text-[12px] text-zinc-400 hover:text-white"
              >
                Open ›
              </Link>
            </div>
            {loading && funding.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-zinc-500">…</p>
            ) : funding.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-zinc-500">
                No pending funding requests
              </p>
            ) : (
              <ul className="divide-y divide-white/[.05]">
                {funding.map((r) => (
                  <li key={r.id}>
                    <Link
                      href="/adminpanel/funding"
                      className="block px-4 py-3 transition hover:bg-white/[.03]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-zinc-100">
                            {r.user?.name ?? `User ${r.userId}`} · {r.planId}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500">
                            {r.user?.email ?? `id ${r.userId}`} · fee{" "}
                            {r.entryFee} · capital {r.capital}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                          pending
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-zinc-600">
                        #{r.id} · {fmtWhen(r.createdAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}

        {canSupport ? (
          <section className="overflow-hidden rounded-xl border border-white/[.1] bg-[#111114]">
            <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="relative">
                  New support messages
                  {supportUnread > 0 ? (
                    <span className="absolute -end-3 -top-0.5 h-2 w-2 rounded-full bg-[#f6465d]" />
                  ) : null}
                </span>
              </h2>
              <Link
                href="/adminpanel/support"
                className="text-[12px] text-zinc-400 hover:text-white"
              >
                Open ›
              </Link>
            </div>
            {loading && support.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-zinc-500">…</p>
            ) : support.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-zinc-500">
                No unread support threads
              </p>
            ) : (
              <ul className="divide-y divide-white/[.05]">
                {support.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={`/adminpanel/support/${t.id}`}
                      className="block px-4 py-3 transition hover:bg-white/[.03]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-zinc-100">
                            {t.subject}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500">
                            {t.user?.name ?? `User ${t.userId}`} ·{" "}
                            {t.user?.email ?? `id ${t.userId}`}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#f6465d]/20 px-2 py-0.5 text-[10px] font-bold text-[#fda4af]">
                          {t.unreadByAdmin}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-[10px] text-zinc-600">
                        #{t.id} · {fmtWhen(t.lastMessageAt)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
