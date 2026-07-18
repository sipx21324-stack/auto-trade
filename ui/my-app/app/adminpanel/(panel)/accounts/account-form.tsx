"use client";

import { useState, useTransition } from "react";
import {
  adminCreateAccount,
  adminDeleteAccount,
  type AdminAccountState,
} from "./actions";

export function CreateAccountForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await adminCreateAccount(undefined, fd);
      if (res?.error) setError(res.error);
      else e.currentTarget.reset();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          name="label"
          placeholder="Account label"
          required
          className="rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
        <input
          name="userId"
          type="number"
          min="1"
          placeholder="Owner user id"
          required
          className="rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <select
          name="type"
          defaultValue="demo"
          className="rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100"
        >
          <option value="demo">Demo</option>
          <option value="real">Real</option>
        </select>
        <input
          name="balance"
          type="number"
          min="0"
          step="0.01"
          placeholder="Balance"
          className="rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
        <input
          name="currency"
          placeholder="Currency"
          defaultValue="USDT"
          className="rounded-lg border border-white/[.12] bg-white/[.04] px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-gradient-to-r from-amber-400 to-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create account"}
        </button>
      </div>
    </form>
  );
}

export function DeleteButton({ id }: { id: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(() => adminDeleteAccount(id));
      }}
    >
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-white/[.12] px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:bg-rose-500/15 hover:text-rose-300 disabled:opacity-60"
      >
        {pending ? "…" : "Delete"}
      </button>
    </form>
  );
}
