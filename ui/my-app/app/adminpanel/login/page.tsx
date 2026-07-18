"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { adminLogin, type LoginState } from "./actions";

export default function AdminLoginPage() {
  const [state, setState] = useState<LoginState>(undefined);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await adminLogin(undefined, fd);
      if (res?.error) setState(res);
    });
  }

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-md rounded-2xl border border-white/[.1] bg-white/[.03] p-8 shadow-lg">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-lg font-black text-white">
            A
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-zinc-50">
              Admin Panel
            </h1>
            <p className="text-xs text-zinc-400">Restricted area</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-zinc-300">Email</span>
            <input
              name="email"
              type="email"
              required
              placeholder="admin@autotrade.com"
              defaultValue="admin@autotrade.com"
              className="rounded-lg border border-white/[.15] bg-transparent px-3 py-2.5 text-sm text-zinc-50 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-zinc-300">Password</span>
            <input
              name="password"
              type="password"
              required
              placeholder="••••••••"
              className="rounded-lg border border-white/[.15] bg-transparent px-3 py-2.5 text-sm text-zinc-50 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/30"
            />
          </label>

          {state?.error && (
            <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="mt-2 h-11 rounded-lg bg-gradient-to-r from-amber-400 to-orange-600 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Signing in…" : "Sign in as Admin"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-zinc-500">
          <Link href="/" className="hover:underline">
            ← Back to site
          </Link>
        </p>
      </div>
    </main>
  );
}
