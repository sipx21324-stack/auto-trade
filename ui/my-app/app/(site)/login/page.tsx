"use client";

import { useState, useTransition, useMemo } from "react";
import { userLogin, type LoginState } from "./actions";
import { AuthCard, Button, ErrorState } from "@/components/ui";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const [state, setState] = useState<LoginState>(undefined);
  const [pending, startTransition] = useTransition();
  const [emailValue, setEmailValue] = useState("");
  const [pwVisible, setPwVisible] = useState(false);

  const emailError = useMemo(() => {
    if (!emailValue) return "";
    if (!EMAIL_RE.test(emailValue)) return "Please enter a valid email address.";
    return "";
  }, [emailValue]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);
    if (emailError) return;
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await userLogin(undefined, fd);
      if (res?.error) setState(res);
    });
  }

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to your AutoTrade account."
      footer={{ text: "Don't have an account?", linkHref: "/register", linkLabel: "Register" }}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {/* Email with live validation */}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">Email</span>
          <input
            name="email"
            type="email"
            required
            placeholder="you@example.com"
            value={emailValue}
            onChange={(e) => setEmailValue(e.target.value)}
            className={`rounded-lg border bg-transparent px-3 py-2.5 text-sm text-foreground outline-none transition focus:ring-2 ${
              emailError
                ? "border-loss-500 focus:border-loss-500 focus:ring-loss-500/30"
                : "border-border-strong focus:border-brand-500 focus:ring-brand-500/30"
            }`}
          />
          {emailError && (
            <p className="text-xs text-loss-500">{emailError}</p>
          )}
        </div>

        {/* Password with show/hide toggle */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">Password</span>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-300"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <input
              name="password"
              type={pwVisible ? "text" : "password"}
              required
              placeholder="••••••••"
              autoComplete="current-password"
              className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2.5 pr-10 text-sm text-foreground outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30"
            />
            <button
              type="button"
              onClick={() => setPwVisible((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
              tabIndex={-1}
              aria-label={pwVisible ? "Hide password" : "Show password"}
            >
              {pwVisible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        {state?.error && <ErrorState message={state.error} />}

        <Button type="submit" loading={pending} className="mt-2" size="lg">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthCard>
  );
}