"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { verifyEmail, type VerifyResult } from "./actions";
import { AuthCard, ErrorState } from "@/components/ui";
import Link from "next/link";
import { LoaderCircle, ShieldCheck, ShieldAlert } from "lucide-react";

export default function VerifyContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<VerifyResult | null>(null);

  useEffect(() => {
    if (!token) {
      setResult({ ok: false, error: "No verification token found in the URL." });
      return;
    }
    startTransition(async () => {
      const res = await verifyEmail(token);
      setResult(res);
    });
  }, [token]);

  return (
    <AuthCard
      title="Email verification"
      subtitle="Validating your email address…"
      footer={{ text: "Back to", linkHref: "/", linkLabel: "home" }}
    >
      <div className="flex flex-col items-center gap-5 py-6 text-center">
        {/* Loading */}
        {pending && (
          <>
            <LoaderCircle size={40} className="animate-spin text-brand-500" />
            <p className="text-sm text-muted">Verifying your email, please wait…</p>
          </>
        )}

        {/* Success — will redirect so this is a brief flash */}
        {!pending && result?.ok && (
          <>
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-profit-500/10">
              <ShieldCheck size={32} className="text-profit-500" />
            </div>
            <div>
              <p className="text-lg font-semibold text-foreground">Email verified!</p>
              <p className="mt-1 text-sm text-muted">Redirecting you now…</p>
            </div>
          </>
        )}

        {/* Error */}
        {!pending && result && !result.ok && (
          <>
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-loss-500/10">
              <ShieldAlert size={32} className="text-loss-500" />
            </div>
            <ErrorState message={result.error} />
            <Link
              href="/register"
              className="mt-2 rounded-lg bg-brand-500 px-6 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            >
              Try again
            </Link>
          </>
        )}
      </div>
    </AuthCard>
  );
}
