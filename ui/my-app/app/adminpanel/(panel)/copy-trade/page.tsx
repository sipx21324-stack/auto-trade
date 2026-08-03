"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { api } from "@/lib/api-client";

type ReqStatus = "pending" | "approved" | "rejected";

type AdminCopyRequest = {
  id: number;
  userId: number;
  displayName: string | null;
  status: ReqStatus;
  accountId: number | null;
  adminNote: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
  user: { id: number; name: string; email: string } | null;
  account: {
    id: number;
    type: string;
    balance: number;
    label: string;
  } | null;
};

const STATUSES: Array<ReqStatus | "ALL"> = [
  "ALL",
  "pending",
  "approved",
  "rejected",
];

function statusPill(s: ReqStatus): string {
  switch (s) {
    case "pending":
      return "bg-amber-500/15 text-amber-300";
    case "approved":
      return "bg-emerald-500/15 text-emerald-300";
    case "rejected":
      return "bg-rose-500/15 text-rose-300";
  }
}

export default function AdminCopyTradePage() {
  const [rows, setRows] = useState<AdminCopyRequest[]>([]);
  const [filter, setFilter] = useState<(typeof STATUSES)[number]>("pending");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await api.get<AdminCopyRequest[]>("/copy-trade/admin", {
        params: filter === "ALL" ? {} : { status: filter },
      });
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string } } }
      )?.response?.data?.message;
      setError(typeof msg === "string" ? msg : "Failed to load requests");
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingCount = useMemo(
    () => rows.filter((r) => r.status === "pending").length,
    [rows],
  );

  async function updateStatus(id: number, status: ReqStatus) {
    setBusyId(id);
    setError("");
    try {
      await api.patch(`/copy-trade/admin/${id}`, {
        status,
        adminNote: note.trim() || undefined,
      });
      setNote("");
      await load();
    } catch (e: unknown) {
      const msg = (
        e as { response?: { data?: { message?: string | string[] } } }
      )?.response?.data?.message;
      setError(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : "Update failed",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-6 py-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-zinc-400">
            <Users className="h-4 w-4" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em]">
              Copy trade
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold text-white">
            Copy-trade listings
          </h1>
          <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-zinc-500">
            Approve = show this user&apos;s real account on /copy-trade with a
            Copy button for others. No money is moved.
            {filter === "pending" ? ` · ${pendingCount} pending` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`h-8 rounded-md px-3 text-[12px] font-medium transition ${
                filter === s
                  ? "bg-white/10 text-white"
                  : "text-zinc-500 hover:bg-white/[0.04] hover:text-zinc-300"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </header>

      <label className="block max-w-xl">
        <span className="text-[11px] uppercase tracking-wide text-zinc-500">
          Admin note (optional, saved on next action)
        </span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="mt-1 h-9 w-full rounded-md border border-white/10 bg-black/40 px-3 text-[13px] text-zinc-200 outline-none focus:border-brand-500/40"
          placeholder="e.g. verified KYC"
        />
      </label>

      {error && (
        <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-300">
          {error}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
        <table className="w-full min-w-[860px] text-start text-[13px]">
          <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-3 py-2.5 font-medium">ID</th>
              <th className="px-3 py-2.5 font-medium">User</th>
              <th className="px-3 py-2.5 font-medium">Display</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium">Real account</th>
              <th className="px-3 py-2.5 font-medium">Created</th>
              <th className="px-3 py-2.5 font-medium text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-3 py-10 text-center text-zinc-500"
                >
                  No requests
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-white/[0.05] text-zinc-200"
                >
                  <td className="px-3 py-3 font-mono tabular-nums text-zinc-400">
                    #{r.id}
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-white">
                      {r.user?.name ?? `User #${r.userId}`}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {r.user?.email ?? `uid ${r.userId}`}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-zinc-400">
                    {r.displayName || "—"}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={`inline-flex rounded-sm px-2 py-0.5 text-[10px] font-semibold uppercase ${statusPill(r.status)}`}
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono text-zinc-400">
                    {r.accountId != null ? (
                      <>
                        #{r.accountId}
                        {r.account
                          ? ` · ${r.account.balance.toLocaleString()} USDT`
                          : ""}
                      </>
                    ) : (
                      "— (links on approve)"
                    )}
                  </td>
                  <td className="px-3 py-3 text-[12px] text-zinc-500">
                    {new Date(r.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-3 text-end">
                    {r.status === "pending" ? (
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void updateStatus(r.id, "approved")}
                          className="h-9 min-w-[5.5rem] rounded-lg bg-emerald-500 px-3.5 text-[12px] font-bold text-black transition hover:bg-emerald-400 disabled:opacity-50"
                        >
                          {busyId === r.id ? "…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={() => void updateStatus(r.id, "rejected")}
                          className="h-9 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 text-[12px] font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-zinc-600">—</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
