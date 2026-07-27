"use client";

import { useState, useEffect, useMemo, useTransition, useCallback } from "react";
import Link from "next/link";
import {
  fetchAutoSubscriptions,
  adminStartAuto,
  adminStopAuto,
  type AutoSubRow,
} from "./actions";

/**
 * Admin report views:
 * - all (default): every real sub + real accounts with balance > 0 (startable)
 * - live: charged + Start Auto ON
 * - charged: prepare ready (any auto status)
 * - pipeline: preparing / failed / idle (ops)
 */
type View = "all" | "live" | "charged" | "pipeline";

const RISK_PRESETS = [0.5, 1, 1.5, 2, 3];
const DEFAULT_RESOLUTION = "30";

function fmtUsd(n: number | null | undefined, digits = 2): string {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return `$${Number(n).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function isCharged(s: AutoSubRow): boolean {
  return (
    s.prepareStatus === "ready" && Number(s.creditedUsd ?? 0) > 0
  );
}

/** Ready+credited and (Start Auto ON or currently in an open trade). */
function isLiveAuto(s: AutoSubRow): boolean {
  if (s.liveArmed != null) return !!s.liveArmed;
  return (
    isCharged(s) &&
    (s.status === "ACTIVE" || Number(s.openBets ?? 0) > 0)
  );
}

/** Keep row after Stop — balance>0, charged, open trade, or any real sub. */
function isStartable(s: AutoSubRow): boolean {
  if (Number(s.accountBalance ?? 0) > 0) return true;
  if (isCharged(s)) return true;
  if (Number(s.openBets ?? 0) > 0) return true;
  return Number(s.id) > 0;
}

function prepareTone(status: string | undefined) {
  switch (status) {
    case "ready":
      return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";
    case "preparing":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/30";
    case "failed":
      return "bg-rose-500/15 text-rose-300 ring-rose-500/30";
    default:
      return "bg-zinc-500/15 text-zinc-400 ring-zinc-500/20";
  }
}

export default function AutoSubscriptionsPage() {
  const [subs, setSubs] = useState<AutoSubRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("all");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [, startTransition] = useTransition();
  const [riskById, setRiskById] = useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  const refresh = useCallback(() => {
    startTransition(async () => {
      const res = await fetchAutoSubscriptions();
      if (res.error) {
        setError(res.error);
      } else {
        setError(null);
        setSubs(res.data);
        setUpdatedAt(new Date());
        setRiskById((prev) => {
          const next = { ...prev };
          for (const s of res.data) {
            if (next[s.id] == null) {
              next[s.id] = Number(s.riskPercent ?? 1) || 1;
            }
          }
          return next;
        });
      }
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 8_000);
    return () => clearInterval(interval);
  }, [refresh]);

  const riskOf = (sub: AutoSubRow) =>
    riskById[sub.id] ?? (Number(sub.riskPercent ?? 1) || 1);

  const handleStart = async (sub: AutoSubRow) => {
    const risk = riskOf(sub);
    if (!(risk > 0) || risk > 10) {
      setActionMsg({ tone: "err", text: "Risk must be between 0.1 and 10%" });
      return;
    }
    setBusyId(sub.id);
    setActionMsg(null);
    try {
      const res = await adminStartAuto({
        accountId: sub.accountId,
        resolution: String(sub.resolution || DEFAULT_RESOLUTION),
        riskPercent: risk,
      });
      if (!res.ok) {
        setActionMsg({ tone: "err", text: res.error ?? "Start failed" });
        return;
      }
      setActionMsg({
        tone: "ok",
        text:
          res.message ??
          `Started #${sub.accountId} @ ${risk}% (${sub.resolution}m)`,
      });
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleStop = async (sub: AutoSubRow) => {
    if (!(Number(sub.id) > 0)) {
      setActionMsg({ tone: "err", text: "No subscription to stop yet" });
      return;
    }
    setBusyId(sub.id);
    setActionMsg(null);
    try {
      const res = await adminStopAuto({ subscriptionId: sub.id });
      if (!res.ok) {
        setActionMsg({ tone: "err", text: res.error ?? "Stop failed" });
        return;
      }
      setActionMsg({
        tone: "ok",
        text: `Stopped Auto on #${sub.accountId} (${sub.resolution}m) — still in list`,
      });
      // Stay on startable list so the row does not "vanish"
      if (view === "live") setView("all");
      refresh();
    } finally {
      setBusyId(null);
    }
  };

  const buckets = useMemo(() => {
    const startable = subs.filter(isStartable);
    const live = subs.filter(isLiveAuto);
    const charged = subs.filter(isCharged);
    const chargedPaused = charged.filter((s) => s.status !== "ACTIVE");
    const preparing = subs.filter((s) => s.prepareStatus === "preparing");
    const failed = subs.filter((s) => s.prepareStatus === "failed");
    const idle = subs.filter(
      (s) => (s.prepareStatus ?? "idle") === "idle",
    );
    const liveCredited = live.reduce(
      (sum, s) => sum + Number(s.creditedUsd ?? 0),
      0,
    );
    const liveRisk = live.reduce(
      (sum, s) => sum + Number(s.accountBalance ?? 0) * (Number(s.riskPercent ?? 0) / 100),
      0,
    );
    return {
      startable,
      live,
      charged,
      chargedPaused,
      preparing,
      failed,
      idle,
      liveCredited,
      liveRisk,
    };
  }, [subs]);

  const filtered = useMemo(() => {
    switch (view) {
      case "live":
        return buckets.live;
      case "charged":
        return buckets.charged;
      case "pipeline":
        return [
          ...buckets.preparing,
          ...buckets.failed,
          ...buckets.idle,
        ];
      default:
        return buckets.startable;
    }
  }, [view, buckets]);

  const viewHint: Record<View, string> = {
    all: "Real accounts with balance > 0 (or existing sub) — Stop keeps them here",
    live: "Real · budget credited · Start Auto ON — will open on next signal",
    charged: "Real · prepare ready & credited (Auto may be ON or paused)",
    pipeline: "Preparing / failed / idle — not yet live-trading",
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Real Auto — startable accounts
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            همه اکانت‌های <strong className="font-medium text-zinc-300">real</strong> با{" "}
            <strong className="font-medium text-zinc-300">موجودی &gt; 0</strong> (و ساب‌های قبلی).
            هر کاربر برای هر TF فقط یک رکورد دارد.
            ستون <strong className="font-medium text-zinc-300">Our wallet</strong> = USDT
            باقی‌مانده روی ولت HD ما؛{" "}
            <strong className="font-medium text-zinc-300">Toobit</strong> = مبلغ
            ارسال‌شده / credited روی صرافی.
            بعد از Stop از لیست حذف نمی‌شوند تا دوباره Start بزنید.
            {updatedAt && (
              <span className="ms-2 text-zinc-600">
                · refreshed {updatedAt.toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/adminpanel/trades"
            className="rounded-lg border border-white/[.1] bg-white/[.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-white/[.08]"
          >
            Open live trades
          </Link>
          <button
            type="button"
            onClick={() => refresh()}
            className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25"
          >
            Refresh
          </button>
        </div>
      </header>

      {actionMsg && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            actionMsg.tone === "ok"
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/25 bg-rose-500/10 text-rose-200"
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Startable (bal > 0)"
          value={buckets.startable.length}
          hint="Stay listed after Stop"
          color="text-sky-300"
          active={view === "all"}
          onClick={() => setView("all")}
        />
        <StatCard
          label="Start Auto ON (live)"
          value={buckets.live.length}
          hint="ready + credited + ACTIVE"
          color="text-emerald-400"
          active={view === "live"}
          onClick={() => setView("live")}
        />
        <StatCard
          label="Credited budget"
          value={fmtUsd(buckets.liveCredited, 2)}
          hint="Sum credited on live armed rows"
          color="text-amber-300"
        />
        <StatCard
          label="Charged but paused"
          value={buckets.chargedPaused.length}
          hint={`${buckets.preparing.length} preparing · ${buckets.failed.length} failed`}
          color="text-zinc-300"
          active={view === "charged"}
          onClick={() => setView("charged")}
        />
      </section>

      <section className="flex flex-wrap items-center gap-2">
        {(
          [
            ["all", `Startable (${buckets.startable.length})`],
            ["live", `Live armed (${buckets.live.length})`],
            ["charged", `All charged (${buckets.charged.length})`],
            [
              "pipeline",
              `Pipeline (${buckets.preparing.length + buckets.failed.length + buckets.idle.length})`,
            ],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              view === id
                ? "bg-emerald-500 text-[#0a0a0a]"
                : "bg-white/[.06] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ms-1 text-[11px] text-zinc-600">{viewHint[view]}</span>
      </section>

      {loading ? (
        <div className="flex flex-1 items-center justify-center py-20 text-sm text-zinc-500">
          Loading charged real autos…
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-20 text-zinc-500">
          <p className="text-sm font-medium text-zinc-400">
            {view === "live"
              ? "هیچ اکانت real با شارژ + Start Auto روشن نیست."
              : view === "all"
                ? "هیچ اکانت real با موجودی > 0 نیست."
                : "No rows in this view."}
          </p>
          {view === "live" && buckets.startable.length > 0 && (
            <button
              type="button"
              onClick={() => setView("all")}
              className="text-xs text-sky-400 hover:underline"
            >
              {buckets.startable.length} startable → see all
            </button>
          )}
          {view === "live" && buckets.chargedPaused.length > 0 && (
            <button
              type="button"
              onClick={() => setView("charged")}
              className="text-xs text-sky-400 hover:underline"
            >
              {buckets.chargedPaused.length} charged but paused → see charged
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-white/[.08] bg-white/[.02]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1280px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/[.08] text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="px-3 py-3 font-medium">Sub</th>
                  <th className="px-3 py-3 font-medium">Email / Account</th>
                  <th className="px-3 py-3 font-medium">TF</th>
                  <th className="px-3 py-3 font-medium">Risk</th>
                  <th className="px-3 py-3 font-medium">Charge</th>
                  <th className="px-3 py-3 font-medium">Our wallet</th>
                  <th className="px-3 py-3 font-medium">Toobit sent</th>
                  <th className="px-3 py-3 font-medium">Ledger / Frozen</th>
                  <th className="px-3 py-3 font-medium">Start Auto</th>
                  <th className="px-3 py-3 font-medium">Admin</th>
                  <th className="px-3 py-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[.05]">
                {filtered.map((sub) => {
                  const prep = sub.prepareStatus ?? "idle";
                  const charged = isCharged(sub);
                  const live = isLiveAuto(sub);
                  const isOn = sub.status === "ACTIVE";
                  const risk = riskOf(sub);
                  const busy = busyId === sub.id;
                  const preparing = prep === "preparing";
                  const isPlaceholder = !(Number(sub.id) > 0);
                  return (
                    <tr
                      key={
                        isPlaceholder
                          ? `acc-${sub.accountId}`
                          : `sub-${sub.id}`
                      }
                      className={`transition-colors hover:bg-white/[.03] ${
                        live ? "bg-emerald-500/[.03]" : ""
                      }`}
                    >
                      <td className="px-3 py-3 font-mono text-xs text-zinc-400">
                        {isPlaceholder ? (
                          <span className="text-zinc-600">—</span>
                        ) : (
                          `#${sub.id}`
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-0.5">
                          {sub.userEmail ? (
                            <a
                              href={`mailto:${sub.userEmail}`}
                              className="text-sm text-zinc-100 hover:text-sky-300"
                            >
                              {sub.userEmail}
                            </a>
                          ) : (
                            <span className="text-zinc-500">no email</span>
                          )}
                          <span className="text-[11px] text-zinc-500">
                            {sub.userName ? `${sub.userName} · ` : ""}
                            {sub.userId}
                          </span>
                          <Link
                            href={`/adminpanel/accounts/${sub.accountId}/wallet-log`}
                            className="text-[11px] text-sky-300/80 hover:text-sky-200"
                          >
                            #{sub.accountId}
                            {sub.accountLabel
                              ? ` · ${sub.accountLabel}`
                              : " · real"}{" "}
                            → wallet
                          </Link>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-300">
                          {sub.resolution}m
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {RISK_PRESETS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setRiskById((prev) => ({
                                  ...prev,
                                  [sub.id]: p,
                                }))
                              }
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums transition ${
                                risk === p
                                  ? "bg-amber-500/25 text-amber-200 ring-1 ring-amber-500/40"
                                  : "bg-white/[.05] text-zinc-500 hover:text-zinc-300"
                              }`}
                            >
                              {p}%
                            </button>
                          ))}
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0.1}
                            max={10}
                            step={0.1}
                            disabled={busy}
                            value={risk}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (!Number.isFinite(v)) return;
                              setRiskById((prev) => ({
                                ...prev,
                                [sub.id]: v,
                              }));
                            }}
                            className="w-16 rounded-md border border-white/[.1] bg-black/40 px-1.5 py-0.5 text-xs tabular-nums text-zinc-100 outline-none focus:border-amber-500/50"
                          />
                          <span className="text-[10px] text-zinc-500">%</span>
                        </div>
                        <div className="mt-1 text-[10px] text-zinc-600">
                          live {Number(sub.riskPercent ?? 0)}% · next ≈{" "}
                          {fmtUsd(
                            Number(sub.accountBalance ?? 0) * (risk / 100),
                            2,
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${prepareTone(prep)}`}
                        >
                          {charged ? "CHARGED" : prep.toUpperCase()}
                        </span>
                        {prep === "failed" && sub.prepareError && (
                          <div
                            className="mt-1 max-w-[160px] truncate text-[10px] text-rose-300/80"
                            title={sub.prepareError}
                          >
                            {sub.prepareError}
                          </div>
                        )}
                        {charged && sub.preparedAt && (
                          <div className="mt-1 text-[10px] text-zinc-600">
                            {timeAgo(sub.preparedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs tabular-nums">
                        <div className="font-medium text-sky-200">
                          {fmtUsd(sub.walletOnChainUsdt, 4)}
                        </div>
                        <div className="text-[10px] text-zinc-600">
                          HD on-chain left
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs tabular-nums">
                        <div className="font-medium text-amber-200">
                          sent{" "}
                          {fmtUsd(
                            sub.toobitSentUsd ??
                              sub.creditedUsd ??
                              sub.allocateUsd,
                            4,
                          )}
                        </div>
                        <div className="text-zinc-400">
                          credited {fmtUsd(sub.creditedUsd, 4)}
                        </div>
                        <div className="text-zinc-600">
                          alloc {fmtUsd(sub.allocateUsd, 2)} · fee{" "}
                          {fmtUsd(sub.feeUsd, 4)}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs tabular-nums text-zinc-300">
                        {fmtUsd(sub.accountBalance, 2)}
                        {Number(sub.accountFrozen ?? 0) > 0 && (
                          <div className="text-zinc-600">
                            frozen {fmtUsd(sub.accountFrozen, 2)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {isOn ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                            ON
                          </span>
                        ) : Number(sub.openBets ?? 0) > 0 ? (
                          <span className="inline-flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                              IN TRADE
                            </span>
                            <span className="text-[10px] text-zinc-500">
                              next signal OFF
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-zinc-500/10 px-2 py-0.5 text-xs font-medium text-zinc-400">
                            OFF
                          </span>
                        )}
                        {Number(sub.openBets ?? 0) > 0 && (
                          <div className="mt-1 text-[10px] text-sky-300/80">
                            {sub.openBets} open
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1.5">
                          {!isOn ? (
                            <button
                              type="button"
                              disabled={busy || preparing}
                              onClick={() => handleStart(sub)}
                              className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {busy ? "…" : `Start ${risk}%`}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                busy ||
                                preparing ||
                                Number(sub.riskPercent ?? 0) === risk
                              }
                              onClick={() => handleStart(sub)}
                              className="rounded-md bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-500/30 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                              title="Change risk% while Auto stays ON"
                            >
                              {busy
                                ? "…"
                                : Number(sub.riskPercent ?? 0) === risk
                                  ? `Risk ${risk}%`
                                  : `Set risk ${risk}%`}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy || !isOn}
                            onClick={() => handleStop(sub)}
                            className="rounded-md bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300 ring-1 ring-rose-500/30 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {busy && isOn ? "…" : "Stop"}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-zinc-500">
                        {timeAgo(sub.updatedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}

function StatCard({
  label,
  value,
  hint,
  color,
  active,
  onClick,
}: {
  label: string;
  value: string | number;
  hint?: string;
  color: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`rounded-xl border px-4 py-3 text-left transition ${
        active
          ? "border-emerald-500/40 bg-emerald-500/10"
          : "border-white/[.08] bg-white/[.03]"
      } ${onClick ? "cursor-pointer hover:bg-white/[.05]" : ""}`}
    >
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {label}
      </p>
      <span className={`mt-1 block text-xl font-bold tabular-nums ${color}`}>
        {value}
      </span>
      {hint && <p className="mt-0.5 text-[11px] text-zinc-600">{hint}</p>}
    </Comp>
  );
}
