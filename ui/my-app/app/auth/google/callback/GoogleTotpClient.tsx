"use client";

import { useState, useTransition } from "react";
import { completeTotpAction } from "@/lib/auth-oauth-actions";
import { useRouter } from "next/navigation";

export default function GoogleTotpClient({
  pendingToken,
  returnTo,
}: {
  pendingToken: string;
  returnTo: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-2xl border border-border-subtle bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          start(async () => {
            const res = await completeTotpAction(pendingToken, code);
            if (res.ok) router.replace(returnTo);
            else if ("error" in res) setError(res.error);
          });
        }}
      >
        <h1 className="text-lg font-semibold text-foreground">Authenticator</h1>
        <p className="text-xs text-muted">
          Enter the 6-digit code from Google Authenticator to finish sign-in.
        </p>
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 text-center text-lg tracking-[0.3em] text-foreground outline-none focus:border-brand-500"
          placeholder="000000"
          required
        />
        {error && <p className="text-xs text-loss-500">{error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-brand-500 py-2.5 text-sm font-semibold text-[#09090b] disabled:opacity-60"
        >
          {pending ? "…" : "Continue"}
        </button>
      </form>
    </main>
  );
}
