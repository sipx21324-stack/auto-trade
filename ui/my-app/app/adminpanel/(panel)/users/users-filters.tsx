"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { AdminRole } from "@/lib/dal";

export type UsersFilterValues = {
  q: string;
  role: string;
  status: string;
  auth: string;
  kyc: string;
  createdFrom: string;
  createdTo: string;
  lastLoginFrom: string;
  lastLoginTo: string;
  neverLoggedIn: boolean;
  sort: string;
  order: string;
  limit: string;
};

const FIELD =
  "w-full rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500";
const LABEL = "block text-[11px] font-medium text-zinc-400";

function buildHref(values: UsersFilterValues, page = 1) {
  const params = new URLSearchParams();
  if (values.q.trim()) params.set("q", values.q.trim());
  if (values.role && values.role !== "all") params.set("role", values.role);
  if (values.status && values.status !== "all")
    params.set("status", values.status);
  if (values.auth && values.auth !== "all") params.set("auth", values.auth);
  if (values.kyc && values.kyc !== "all") params.set("kyc", values.kyc);
  if (values.createdFrom) params.set("createdFrom", values.createdFrom);
  if (values.createdTo) params.set("createdTo", values.createdTo);
  if (values.neverLoggedIn) {
    params.set("neverLoggedIn", "true");
  } else {
    if (values.lastLoginFrom)
      params.set("lastLoginFrom", values.lastLoginFrom);
    if (values.lastLoginTo) params.set("lastLoginTo", values.lastLoginTo);
  }
  if (values.sort && values.sort !== "createdAt")
    params.set("sort", values.sort);
  if (values.order && values.order !== "desc") params.set("order", values.order);
  if (values.limit && values.limit !== "25") params.set("limit", values.limit);
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/adminpanel/users?${qs}` : "/adminpanel/users";
}

export function UsersFilters({
  roles,
  initial,
}: {
  roles: AdminRole[];
  initial: UsersFilterValues;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [advanced, setAdvanced] = useState(() =>
    Boolean(
      initial.createdFrom ||
        initial.createdTo ||
        initial.lastLoginFrom ||
        initial.lastLoginTo ||
        initial.neverLoggedIn ||
        (initial.kyc && initial.kyc !== "all") ||
        (initial.auth && initial.auth !== "all"),
    ),
  );
  const [values, setValues] = useState(initial);

  const activeCount = useMemo(() => {
    let n = 0;
    if (values.q.trim()) n++;
    if (values.role !== "all") n++;
    if (values.status !== "all") n++;
    if (values.auth !== "all") n++;
    if (values.kyc !== "all") n++;
    if (values.createdFrom || values.createdTo) n++;
    if (values.neverLoggedIn || values.lastLoginFrom || values.lastLoginTo) n++;
    return n;
  }, [values]);

  function set<K extends keyof UsersFilterValues>(
    key: K,
    value: UsersFilterValues[K],
  ) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function apply(e?: React.FormEvent) {
    e?.preventDefault();
    startTransition(() => {
      router.push(buildHref(values, 1));
    });
  }

  function reset() {
    const cleared: UsersFilterValues = {
      q: "",
      role: "all",
      status: "all",
      auth: "all",
      kyc: "all",
      createdFrom: "",
      createdTo: "",
      lastLoginFrom: "",
      lastLoginTo: "",
      neverLoggedIn: false,
      sort: "createdAt",
      order: "desc",
      limit: "25",
    };
    setValues(cleared);
    startTransition(() => {
      router.push("/adminpanel/users");
    });
  }

  return (
    <form
      onSubmit={apply}
      className="mb-6 rounded-xl border border-white/[.1] bg-white/[.02] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-50">Filters</h2>
          <p className="text-xs text-zinc-500">
            Search and narrow the user list
            {activeCount > 0 ? ` · ${activeCount} active` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdvanced((v) => !v)}
          className="rounded-lg border border-white/[.1] px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[.04]"
        >
          {advanced ? "Hide advanced" : "Advanced filters"}
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={LABEL}>
          Search
          <input
            value={values.q}
            onChange={(e) => set("q", e.target.value)}
            placeholder="Name, email, or ID"
            className={`mt-1 ${FIELD}`}
          />
        </label>

        <label className={LABEL}>
          Role
          <select
            value={values.role}
            onChange={(e) => set("role", e.target.value)}
            className={`mt-1 ${FIELD}`}
          >
            <option value="all">All roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.slug}>
                {r.name}
              </option>
            ))}
          </select>
        </label>

        <label className={LABEL}>
          Status
          <select
            value={values.status}
            onChange={(e) => set("status", e.target.value)}
            className={`mt-1 ${FIELD}`}
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>

        <label className={LABEL}>
          Per page
          <select
            value={values.limit}
            onChange={(e) => set("limit", e.target.value)}
            className={`mt-1 ${FIELD}`}
          >
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
        </label>
      </div>

      {advanced && (
        <div className="mt-3 grid gap-3 border-t border-white/[.06] pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={LABEL}>
            Auth method
            <select
              value={values.auth}
              onChange={(e) => set("auth", e.target.value)}
              className={`mt-1 ${FIELD}`}
            >
              <option value="all">Any</option>
              <option value="password">Has password</option>
              <option value="google">Google linked</option>
              <option value="telegram">Telegram linked</option>
              <option value="oauth">Any OAuth</option>
            </select>
          </label>

          <label className={LABEL}>
            KYC
            <select
              value={values.kyc}
              onChange={(e) => set("kyc", e.target.value)}
              className={`mt-1 ${FIELD}`}
            >
              <option value="all">All</option>
              <option value="none">None</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>

          <label className={LABEL}>
            Sort by
            <select
              value={values.sort}
              onChange={(e) => set("sort", e.target.value)}
              className={`mt-1 ${FIELD}`}
            >
              <option value="createdAt">Created</option>
              <option value="updatedAt">Updated</option>
              <option value="lastLoginAt">Last login</option>
              <option value="id">ID</option>
              <option value="name">Name</option>
              <option value="email">Email</option>
            </select>
          </label>

          <label className={LABEL}>
            Order
            <select
              value={values.order}
              onChange={(e) => set("order", e.target.value)}
              className={`mt-1 ${FIELD}`}
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </label>

          <label className={LABEL}>
            Created from
            <input
              type="date"
              value={values.createdFrom}
              onChange={(e) => set("createdFrom", e.target.value)}
              className={`mt-1 ${FIELD}`}
            />
          </label>

          <label className={LABEL}>
            Created to
            <input
              type="date"
              value={values.createdTo}
              onChange={(e) => set("createdTo", e.target.value)}
              className={`mt-1 ${FIELD}`}
            />
          </label>

          <label className={LABEL}>
            Last login from
            <input
              type="date"
              value={values.lastLoginFrom}
              disabled={values.neverLoggedIn}
              onChange={(e) => set("lastLoginFrom", e.target.value)}
              className={`mt-1 ${FIELD} disabled:opacity-40`}
            />
          </label>

          <label className={LABEL}>
            Last login to
            <input
              type="date"
              value={values.lastLoginTo}
              disabled={values.neverLoggedIn}
              onChange={(e) => set("lastLoginTo", e.target.value)}
              className={`mt-1 ${FIELD} disabled:opacity-40`}
            />
          </label>

          <label className="flex items-center gap-2 pt-5 text-sm text-zinc-300 sm:col-span-2">
            <input
              type="checkbox"
              checked={values.neverLoggedIn}
              onChange={(e) => set("neverLoggedIn", e.target.checked)}
              className="rounded border-white/20 bg-white/5"
            />
            Never logged in
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-60"
        >
          {pending ? "Applying…" : "Apply filters"}
        </button>
        <button
          type="button"
          onClick={reset}
          disabled={pending}
          className="rounded-lg border border-white/[.12] px-4 py-2 text-sm text-zinc-300 transition hover:bg-white/[.04] disabled:opacity-60"
        >
          Reset
        </button>
      </div>
    </form>
  );
}

export function UsersPagination({
  page,
  totalPages,
  total,
  limit,
  values,
}: {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  values: UsersFilterValues;
}) {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  const pages = useMemo(() => {
    const maxButtons = 7;
    if (totalPages <= maxButtons) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const set = new Set<number>([1, totalPages, page, page - 1, page + 1]);
    if (page <= 3) {
      set.add(2);
      set.add(3);
      set.add(4);
    }
    if (page >= totalPages - 2) {
      set.add(totalPages - 1);
      set.add(totalPages - 2);
      set.add(totalPages - 3);
    }
    return [...set].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  }, [page, totalPages]);

  return (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-zinc-500">
        Showing {from}–{to} of {total}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <Link
          href={buildHref(values, Math.max(1, page - 1))}
          aria-disabled={page <= 1}
          className={`rounded-lg border border-white/[.1] px-3 py-1.5 text-xs transition ${
            page <= 1
              ? "pointer-events-none opacity-40"
              : "text-zinc-300 hover:bg-white/[.04]"
          }`}
        >
          Prev
        </Link>
        {pages.map((p, i) => {
          const prev = pages[i - 1];
          const showEllipsis = prev != null && p - prev > 1;
          return (
            <span key={p} className="flex items-center gap-1">
              {showEllipsis && (
                <span className="px-1 text-xs text-zinc-600">…</span>
              )}
              <Link
                href={buildHref(values, p)}
                className={`min-w-8 rounded-lg border px-2.5 py-1.5 text-center text-xs transition ${
                  p === page
                    ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                    : "border-white/[.1] text-zinc-300 hover:bg-white/[.04]"
                }`}
              >
                {p}
              </Link>
            </span>
          );
        })}
        <Link
          href={buildHref(values, Math.min(totalPages, page + 1))}
          aria-disabled={page >= totalPages}
          className={`rounded-lg border border-white/[.1] px-3 py-1.5 text-xs transition ${
            page >= totalPages
              ? "pointer-events-none opacity-40"
              : "text-zinc-300 hover:bg-white/[.04]"
          }`}
        >
          Next
        </Link>
      </div>
    </div>
  );
}
