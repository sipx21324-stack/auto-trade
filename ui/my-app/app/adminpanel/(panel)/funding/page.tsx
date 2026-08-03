"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Landmark, Search, X } from "lucide-react";
import { api } from "@/lib/api-client";
import { FUNDING_PLANS, type FundingPlanId } from "@/lib/funding-plans";
import { useToast } from "@/components/Toast";

type ChallengeStatus =
  | "pending"
  | "challenge"
  | "passed"
  | "funded"
  | "failed"
  | "reset";

type AdminChallenge = {
  id: number;
  userId: number;
  planId: FundingPlanId;
  status: ChallengeStatus;
  accountId: number | null;
  feePaid: boolean;
  capital: string;
  entryFee: string;
  profitTargetUsdt: string;
  dailyDdUsdt: string;
  maxDdUsdt: string;
  minTradingDays: number;
  equity: string | null;
  pnlUsdt: string;
  pnlPct: string;
  dailyDdUsedUsdt: string;
  maxDdUsedUsdt: string;
  tradingDays: number;
  successfulPayouts: number;
  profitSplitTraderPct: number;
  adminNote: string | null;
  createdAt: string;
  updatedAt: string;
  user: { id: number; name: string; email: string } | null;
};

const ALL_STATUSES: ChallengeStatus[] = [
  "pending",
  "challenge",
  "passed",
  "funded",
  "failed",
  "reset",
];

function statusPill(s: ChallengeStatus): string {
  switch (s) {
    case "pending":
      return "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/25";
    case "challenge":
      return "bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/25";
    case "passed":
      return "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25";
    case "funded":
      return "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/30";
    case "failed":
      return "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/25";
    case "reset":
      return "bg-zinc-500/15 text-zinc-400 ring-1 ring-zinc-500/20";
  }
}

function fmtWhen(iso: string) {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export default function AdminFundingPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<AdminChallenge[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<Set<ChallengeStatus>>(
    () => new Set(ALL_STATUSES.filter((s) => s !== "reset")),
  );
  const [planFilter, setPlanFilter] = useState<"ALL" | FundingPlanId>("ALL");

  const [createUserId, setCreateUserId] = useState("");
  const [createPlan, setCreatePlan] = useState<FundingPlanId>("pro");
  const [createStatus, setCreateStatus] =
    useState<ChallengeStatus>("challenge");
  const [createWaiveFee, setCreateWaiveFee] = useState(false);
  const [creating, setCreating] = useState(false);
  const [waiveFee, setWaiveFee] = useState(false);

  const [form, setForm] = useState({
    status: "challenge" as ChallengeStatus,
    equity: "",
    pnlUsdt: "",
    pnlPct: "",
    dailyDdUsedUsdt: "",
    maxDdUsedUsdt: "",
    tradingDays: "",
    successfulPayouts: "",
    profitSplitTraderPct: "",
    adminNote: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<AdminChallenge[]>("/funding/admin", {
        params: { status: "ALL" },
      });
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch {
      toast("Failed to load funding challenges", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(
    () => rows.find((r) => r.id === selectedId) ?? null,
    [rows, selectedId],
  );

  useEffect(() => {
    if (!selected) return;
    setForm({
      status: selected.status,
      equity: selected.equity ?? "",
      pnlUsdt: selected.pnlUsdt,
      pnlPct: selected.pnlPct,
      dailyDdUsedUsdt: selected.dailyDdUsedUsdt,
      maxDdUsedUsdt: selected.maxDdUsedUsdt,
      tradingDays: String(selected.tradingDays),
      successfulPayouts: String(selected.successfulPayouts),
      profitSplitTraderPct: String(selected.profitSplitTraderPct),
      adminNote: selected.adminNote ?? "",
    });
    setWaiveFee(false);
  }, [selected]);

  const summary = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of ALL_STATUSES) counts[s] = 0;
    for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
    return counts;
  }, [rows]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter.size > 0 && !statusFilter.has(r.status)) return false;
      if (planFilter !== "ALL" && r.planId !== planFilter) return false;
      if (!needle) return true;
      const hay = [
        String(r.id),
        String(r.userId),
        r.planId,
        r.user?.name ?? "",
        r.user?.email ?? "",
        r.accountId != null ? String(r.accountId) : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, statusFilter, planFilter, q]);

  function toggleStatus(s: ChallengeStatus) {
    setStatusFilter((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  async function createChallenge() {
    const userId = Number(createUserId);
    if (!Number.isFinite(userId) || userId < 1) {
      toast("Enter a valid user id", "error");
      return;
    }
    setCreating(true);
    try {
      await api.post("/funding/admin", {
        userId,
        planId: createPlan,
        status: createStatus,
        waiveFee: createWaiveFee,
      });
      setCreateUserId("");
      setCreateWaiveFee(false);
      toast("Challenge created", "success");
      await load();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      toast(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : "Create failed — check balance or enable Waive entry fee",
        "error",
      );
    } finally {
      setCreating(false);
    }
  }

  async function saveSelected() {
    if (!selected) return;
    setBusyId(selected.id);
    try {
      const body: Record<string, unknown> = { status: form.status };
      if (form.equity !== "") body.equity = Number(form.equity);
      if (form.pnlUsdt !== "") body.pnlUsdt = Number(form.pnlUsdt);
      if (form.pnlPct !== "") body.pnlPct = Number(form.pnlPct);
      if (form.dailyDdUsedUsdt !== "")
        body.dailyDdUsedUsdt = Number(form.dailyDdUsedUsdt);
      if (form.maxDdUsedUsdt !== "")
        body.maxDdUsedUsdt = Number(form.maxDdUsedUsdt);
      if (form.tradingDays !== "")
        body.tradingDays = Number(form.tradingDays);
      if (form.successfulPayouts !== "")
        body.successfulPayouts = Number(form.successfulPayouts);
      if (form.profitSplitTraderPct !== "")
        body.profitSplitTraderPct = Number(form.profitSplitTraderPct);
      body.adminNote = form.adminNote;
      if (waiveFee) body.waiveFee = true;

      await api.patch(`/funding/admin/${selected.id}`, body);
      toast("Saved", "success");
      await load();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string | string[] } } })
              .response?.data?.message
          : undefined;
      toast(
        Array.isArray(msg)
          ? msg.join(", ")
          : typeof msg === "string"
            ? msg
            : "Update failed — check real USDT balance for entry fee",
        "error",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function syncSelected() {
    if (!selected) return;
    setBusyId(selected.id);
    try {
      await api.post(`/funding/admin/${selected.id}/sync`);
      toast("Synced", "success");
      await load();
    } catch {
      toast("Sync failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-6 py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-zinc-50">
            <Landmark className="h-6 w-6 text-emerald-400" />
            Funding challenges
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Pending requests wait for approval. Cancelled user requests are
            deleted. Failed challenges stay in history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-white/[.12] px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/[.05]"
        >
          Refresh
        </button>
      </div>

      {/* Status summary chips */}
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {ALL_STATUSES.map((s) => {
          const on = statusFilter.has(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => toggleStatus(s)}
              className={`rounded-xl border px-3 py-3 text-start transition ${
                on
                  ? "border-emerald-400/35 bg-emerald-500/10"
                  : "border-white/[.08] bg-white/[.02] opacity-55 hover:opacity-90"
              }`}
            >
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                {s}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-100">
                {summary[s] ?? 0}
              </p>
            </button>
          );
        })}
      </div>

      {/* Advanced filters */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-white/[.1] bg-[#111114] p-4">
        <label className="min-w-[14rem] flex-1 text-xs text-zinc-400">
          User
          <div className="relative mt-1">
            <Search
              size={14}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, email, user id…"
              className="w-full rounded-lg border border-white/[.1] bg-black/40 py-2 pe-9 ps-9 text-sm text-zinc-100 outline-none focus:border-emerald-500/40"
            />
            {q ? (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 hover:text-white"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
        </label>
        <label className="text-xs text-zinc-400">
          Plan
          <select
            value={planFilter}
            onChange={(e) =>
              setPlanFilter(e.target.value as "ALL" | FundingPlanId)
            }
            className="mt-1 block rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
          >
            <option value="ALL">All plans</option>
            {FUNDING_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {p.capitalLabel}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => {
            setQ("");
            setPlanFilter("ALL");
            setStatusFilter(new Set(ALL_STATUSES.filter((s) => s !== "reset")));
          }}
          className="rounded-lg border border-white/[.12] px-3 py-2 text-xs text-zinc-300 hover:bg-white/[.05]"
        >
          Reset filters
        </button>
        <p className="ms-auto self-center text-[12px] tabular-nums text-zinc-500">
          {visible.length} / {rows.length}
        </p>
      </div>

      {/* Create */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-dashed border-white/[.12] bg-white/[.02] p-4">
        <label className="text-xs text-zinc-400">
          User ID
          <input
            value={createUserId}
            onChange={(e) => setCreateUserId(e.target.value)}
            className="mt-1 block w-28 rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
            placeholder="12"
          />
        </label>
        <label className="text-xs text-zinc-400">
          Plan
          <select
            value={createPlan}
            onChange={(e) => setCreatePlan(e.target.value as FundingPlanId)}
            className="mt-1 block rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
          >
            {FUNDING_PLANS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {p.capitalLabel}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-zinc-400">
          Status
          <select
            value={createStatus}
            onChange={(e) =>
              setCreateStatus(e.target.value as ChallengeStatus)
            }
            className="mt-1 block rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
          >
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={createWaiveFee}
            onChange={(e) => setCreateWaiveFee(e.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-black/40"
          />
          Waive entry fee
        </label>
        <button
          type="button"
          disabled={creating}
          onClick={() => void createChallenge()}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {creating ? "Creating…" : "Create challenge"}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.75fr)]">
        <div className="overflow-hidden rounded-xl border border-white/[.1] bg-[#0d0d10]">
          <div className="max-h-[min(70vh,40rem)] overflow-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-white/[.08] bg-[#151518] text-[10px] uppercase tracking-[0.08em] text-zinc-500">
                <tr>
                  <th className="px-3 py-3 font-semibold">ID</th>
                  <th className="px-3 py-3 font-semibold">User</th>
                  <th className="px-3 py-3 font-semibold">Plan</th>
                  <th className="px-3 py-3 font-semibold">Status</th>
                  <th className="px-3 py-3 font-semibold">PnL</th>
                  <th className="px-3 py-3 font-semibold">Acct</th>
                  <th className="px-3 py-3 font-semibold">Days</th>
                  <th className="px-3 py-3 font-semibold">Updated</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-16 text-center text-zinc-500"
                    >
                      Loading…
                    </td>
                  </tr>
                ) : visible.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-16 text-center text-zinc-500"
                    >
                      No challenges match filters
                    </td>
                  </tr>
                ) : (
                  visible.map((r) => {
                    const active = selectedId === r.id;
                    const pending = r.status === "pending";
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className={`cursor-pointer border-t border-white/[.05] transition ${
                          active
                            ? "bg-emerald-500/[0.07]"
                            : pending
                              ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.07]"
                              : "hover:bg-white/[.03]"
                        }`}
                      >
                        <td className="px-3 py-3 font-mono text-[12px] text-zinc-400">
                          #{r.id}
                          {pending ? (
                            <span className="ms-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                          ) : null}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-zinc-100">
                            {r.user?.name ?? `User ${r.userId}`}
                          </p>
                          <p className="truncate text-[11px] text-zinc-500">
                            {r.user?.email ?? `id ${r.userId}`}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-mono text-[12px] uppercase text-zinc-200">
                            {r.planId}
                          </p>
                          <p className="text-[10px] text-zinc-500">
                            {r.capital} · fee {r.entryFee}
                            {r.feePaid ? (
                              <span className="ms-1 text-emerald-400">paid</span>
                            ) : null}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusPill(r.status)}`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td
                          className={`px-3 py-3 font-mono text-[12px] tabular-nums ${
                            Number(r.pnlUsdt) >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {r.pnlUsdt}
                        </td>
                        <td className="px-3 py-3 font-mono text-[12px] tabular-nums text-zinc-400">
                          {r.accountId ?? "—"}
                        </td>
                        <td className="px-3 py-3 font-mono text-[12px] tabular-nums text-zinc-300">
                          {r.tradingDays}/{r.minTradingDays}
                        </td>
                        <td className="px-3 py-3 font-mono text-[10px] tabular-nums text-zinc-500">
                          {fmtWhen(r.updatedAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-white/[.1] bg-[#111114] p-4">
          <h2 className="text-sm font-semibold text-zinc-100">
            {selected ? `Edit #${selected.id}` : "Select a challenge"}
          </h2>
          {!selected ? (
            <p className="mt-4 text-sm text-zinc-500">
              Click a row to update status and metrics.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              <label className="block text-xs text-zinc-400">
                Status
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      status: e.target.value as ChallengeStatus,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
                >
                  {ALL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ["equity", "Equity"],
                  ["pnlUsdt", "PnL USDT"],
                  ["pnlPct", "PnL %"],
                  ["dailyDdUsedUsdt", "Daily DD used"],
                  ["maxDdUsedUsdt", "Max DD used"],
                  ["tradingDays", "Trading days"],
                  ["successfulPayouts", "Successful payouts"],
                  ["profitSplitTraderPct", "Trader split %"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block text-xs text-zinc-400">
                  {label}
                  <input
                    value={form[key]}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, [key]: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 font-mono text-sm text-zinc-100"
                  />
                </label>
              ))}
              <label className="block text-xs text-zinc-400">
                Admin note
                <textarea
                  value={form.adminNote}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, adminNote: e.target.value }))
                  }
                  rows={3}
                  className="mt-1 w-full rounded-lg border border-white/[.1] bg-black/40 px-3 py-2 text-sm text-zinc-100"
                />
              </label>
              <p className="text-[11px] text-zinc-500">
                Account #{selected.accountId ?? "—"} · fee{" "}
                {selected.feePaid ? "paid" : "unpaid"} · entry{" "}
                {selected.entryFee} USDT
              </p>
              {!selected.feePaid ? (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-100">
                  <input
                    type="checkbox"
                    checked={waiveFee}
                    onChange={(e) => setWaiveFee(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-black/40"
                  />
                  <span>
                    <span className="font-semibold">Waive entry fee</span>
                    <span className="mt-0.5 block text-amber-100/75">
                      Approve without charging real USDT.
                    </span>
                  </span>
                </label>
              ) : null}
              <button
                type="button"
                disabled={busyId === selected.id}
                onClick={() => void saveSelected()}
                className="w-full rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-black transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {busyId === selected.id ? "Saving…" : "Save changes"}
              </button>
              <button
                type="button"
                disabled={busyId === selected.id || !selected.accountId}
                onClick={() => void syncSelected()}
                className="w-full rounded-lg border border-white/[.14] py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/[.05] disabled:opacity-50"
              >
                Sync from positions
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
