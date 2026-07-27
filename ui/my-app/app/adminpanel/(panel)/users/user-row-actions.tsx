"use client";

import { useEffect, useState, useTransition } from "react";
import { KeyRound, RefreshCw, Copy, Check, X } from "lucide-react";
import {
  adminChangeUserRole,
  adminResetUserPassword,
  adminSetUserActive,
} from "./actions";
import type { RoleOption } from "./user-form";

type Props = {
  userId: number;
  userName: string;
  currentRoleId: number | null;
  currentRoleSlug: string | null;
  isActive: boolean;
  isSelf: boolean;
  actorSlug: string;
  roles: RoleOption[];
};

function generatePassword(length = 12) {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function UserRowActions({
  userId,
  userName,
  currentRoleId,
  currentRoleSlug,
  isActive,
  isSelf,
  actorSlug,
  roles,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [savedPassword, setSavedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pwPending, startPw] = useTransition();

  const isSuper = actorSlug === "super_admin";
  const options = isSuper
    ? roles
    : roles.filter((r) => r.slug !== "super_admin");

  const lockedSuper =
    currentRoleSlug === "super_admin" && actorSlug !== "super_admin";
  const disabled = pending || lockedSuper;

  useEffect(() => {
    if (!pwOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePwModal();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [pwOpen]);

  function closePwModal() {
    setPwOpen(false);
    setPassword("");
    setPwError(null);
    setSavedPassword(null);
    setCopied(false);
  }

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

  function openReset() {
    setPwError(null);
    setSavedPassword(null);
    setCopied(false);
    setPassword(generatePassword());
    setPwOpen(true);
  }

  function submitReset(e: React.FormEvent) {
    e.preventDefault();
    setPwError(null);
    if (password.length < 6) {
      setPwError("Password must be at least 6 characters");
      return;
    }
    startPw(async () => {
      const res = await adminResetUserPassword(userId, password);
      if (res?.error) {
        setPwError(res.error);
        return;
      }
      setSavedPassword(password);
    });
  }

  async function copyPassword() {
    if (!savedPassword) return;
    try {
      await navigator.clipboard.writeText(savedPassword);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setPwError("Copy failed — select and copy manually");
    }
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

        {isSuper && (
          <button
            type="button"
            onClick={openReset}
            title="Set a new password for this user"
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300 ring-1 ring-inset ring-amber-500/30 transition hover:bg-amber-500/25"
          >
            <KeyRound size={12} />
            New password
          </button>
        )}
      </div>
      {error && (
        <p className="max-w-[14rem] text-right text-[10px] text-rose-400">
          {error}
        </p>
      )}

      {pwOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={closePwModal}
          role="presentation"
        >
          <div
            className="relative w-full max-w-sm rounded-xl border border-white/[.12] bg-zinc-950 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              onClick={closePwModal}
              className="absolute end-3 top-3 rounded-md p-1 text-zinc-500 transition hover:bg-white/[.06] hover:text-zinc-200"
              aria-label="Close"
            >
              <X size={16} />
            </button>

            <h3 className="pr-8 text-sm font-semibold text-zinc-50">
              Reset password
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Set a new password for{" "}
              <span className="font-medium text-zinc-200">{userName}</span> so
              you can sign in as them.
            </p>

            {savedPassword ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-emerald-400">
                  Password updated. Copy it now — it won’t be shown again.
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-white/[.1] bg-black/40 px-3 py-2.5">
                  <code className="min-w-0 flex-1 break-all text-sm font-semibold tracking-wide text-zinc-100">
                    {savedPassword}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyPassword()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-300 ring-1 ring-sky-500/30 hover:bg-sky-500/25"
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={closePwModal}
                  className="w-full rounded-lg border border-white/[.12] py-2 text-sm text-zinc-300 hover:bg-white/[.04]"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submitReset} className="mt-4 space-y-3">
                <label className="block text-[11px] text-zinc-400">
                  New password
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={6}
                      required
                      autoFocus
                      className="w-full rounded-lg border border-white/[.12] bg-black/40 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-500/50"
                    />
                    <button
                      type="button"
                      onClick={() => setPassword(generatePassword())}
                      title="Generate"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[.12] px-2.5 text-xs text-zinc-300 hover:bg-white/[.04]"
                    >
                      <RefreshCw size={13} />
                      Gen
                    </button>
                  </div>
                </label>
                {pwError && (
                  <p className="text-xs text-rose-400">{pwError}</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={closePwModal}
                    className="flex-1 rounded-lg border border-white/[.12] py-2 text-sm text-zinc-300 hover:bg-white/[.04]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={pwPending}
                    className="flex-1 rounded-lg bg-amber-500 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
                  >
                    {pwPending ? "Saving…" : "Set password"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
