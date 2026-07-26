"use client";

import { useState, useTransition } from "react";
import { adminChangeUserRole, adminSetUserActive } from "./actions";
import type { RoleOption } from "./user-form";

type Props = {
  userId: number;
  currentRoleId: number | null;
  currentRoleSlug: string | null;
  isActive: boolean;
  isSelf: boolean;
  actorSlug: string;
  roles: RoleOption[];
};

export function UserRowActions({
  userId,
  currentRoleId,
  currentRoleSlug,
  isActive,
  isSelf,
  actorSlug,
  roles,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const options =
    actorSlug === "super_admin"
      ? roles
      : roles.filter((r) => r.slug !== "super_admin");

  const lockedSuper =
    currentRoleSlug === "super_admin" && actorSlug !== "super_admin";
  const disabled = pending || lockedSuper;

  function onRoleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const roleId = Number(e.target.value);
    if (!roleId || roleId === currentRoleId) return;
    setError(null);
    startTransition(async () => {
      const res = await adminChangeUserRole(userId, roleId);
      if (res?.error) {
        setError(res.error);
        e.target.value = String(currentRoleId ?? "");
      }
    });
  }

  function onToggleActive() {
    if (isSelf) {
      setError("Cannot deactivate your own account");
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await adminSetUserActive(userId, !isActive);
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <select
          value={currentRoleId ?? ""}
          disabled={disabled || isSelf}
          onChange={onRoleChange}
          title={isSelf ? "Cannot change your own role here" : undefined}
          className="max-w-[9.5rem] rounded-md border border-white/[.12] bg-black/40 px-2 py-1 text-xs text-zinc-100 disabled:opacity-50"
        >
          {options.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={disabled || isSelf}
          onClick={onToggleActive}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-inset disabled:opacity-50 ${
            isActive
              ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30 hover:bg-emerald-500/25"
              : "bg-zinc-500/15 text-zinc-400 ring-zinc-500/30 hover:bg-zinc-500/25"
          }`}
        >
          {pending ? "…" : isActive ? "Active" : "Inactive"}
        </button>
      </div>
      {error && (
        <p className="max-w-[14rem] text-right text-[10px] text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
