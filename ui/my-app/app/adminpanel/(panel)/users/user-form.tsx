"use client";

import { useState, useTransition } from "react";
import { adminCreateUser } from "./actions";

export type RoleOption = {
  id: number;
  name: string;
  slug: string;
};

const ROLE_HINT: Record<string, string> = {
  super_admin: "Full access — Administrator",
  admin: "Staff access (accounts, trades, bots)",
  support: "Support chats only",
  user: "Regular end user",
};

type Props = {
  roles: RoleOption[];
  actorSlug: string;
};

export function CreateUserForm({ roles, actorSlug }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [pending, startTransition] = useTransition();

  const options =
    actorSlug === "super_admin"
      ? roles
      : roles.filter((r) => r.slug !== "super_admin");

  const defaultRole =
    options.find((r) => r.slug === "user") ?? options[0] ?? null;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(false);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const roleId = Number(fd.get("roleId"));
    const role = options.find((r) => r.id === roleId);
    if (role) fd.set("roleSlug", role.slug);

    startTransition(async () => {
      const res = await adminCreateUser(undefined, fd);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setOk(true);
      form.reset();
      if (defaultRole) {
        const select = form.elements.namedItem("roleId") as HTMLSelectElement | null;
        if (select) select.value = String(defaultRole.id);
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-white/[.1] bg-white/[.02] p-5"
    >
      <h2 className="text-sm font-semibold text-zinc-50">Create user</h2>
      <p className="mt-1 text-xs text-zinc-500">
        Super Admin, Admin (staff), Support (chat), or regular User.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-[11px] text-zinc-400">
          Name
          <input
            name="name"
            required
            placeholder="Full name"
            className="mt-1 w-full rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </label>
        <label className="block text-[11px] text-zinc-400">
          Email
          <input
            name="email"
            type="email"
            required
            placeholder="email@example.com"
            className="mt-1 w-full rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </label>
        <label className="block text-[11px] text-zinc-400">
          Password
          <input
            name="password"
            type="password"
            required
            minLength={6}
            placeholder="Min 6 characters"
            className="mt-1 w-full rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </label>
        <label className="block text-[11px] text-zinc-400">
          Role
          <select
            name="roleId"
            required
            defaultValue={defaultRole ? String(defaultRole.id) : ""}
            className="mt-1 w-full rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100"
          >
            {options.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {ROLE_HINT[r.slug] ? ` — ${ROLE_HINT[r.slug]}` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
      {ok && (
        <p className="mt-3 text-xs text-emerald-400">User created successfully.</p>
      )}

      <div className="mt-4 flex justify-end">
        <button
          type="submit"
          disabled={pending || options.length === 0}
          className="rounded-lg bg-gradient-to-r from-amber-400 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create user"}
        </button>
      </div>
    </form>
  );
}
