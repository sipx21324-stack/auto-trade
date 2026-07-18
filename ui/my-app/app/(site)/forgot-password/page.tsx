"use client";

import { useState, useTransition } from "react";
import { requestPasswordReset, type ForgotState } from "./actions";
import { AuthCard, Button, ErrorState } from "@/components/ui";
import { MailCheck } from "lucide-react";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const [state, setState] = useState<ForgotState>(undefined);
  const [pending, startTransition] = useTransition();
  const [emailValue, setEmailValue] = useState("");
  const [emailError, setEmailError] = useState("");

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);

    if (!EMAIL_RE.test(emailValue)) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    setEmailError("");

    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await requestPasswordReset(undefined, fd);
      if (res) setState(res);
    });
  }

  if (state?.success) {
    return (
      <AuthCard
        title="Check your email"
        subtitle="We've got you covered."
        footer={{ text: "Remembered it?", linkHref: "/login", linkLabel: "Sign in" }}
      >
        <div className="flex flex-col items-center gap-4 rounded-xl border border-brand-500/20 bg-brand-500/5 p-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/10">
            <MailCheck size={28} className="text-brand-500" />
          </div>
          <p className="text-sm text-foreground/80 leading-relaxed">
            {state.success}
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your email and we'll send you a reset link."
      footer={{ text: "Remembered it?", linkHref: "/login", linkLabel: "Sign in" }}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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

        {state?.error && <ErrorState message={state.error} />}

        <Button type="submit" loading={pending} className="mt-2" size="lg">
          {pending ? "Sending…" : "Send reset link"}
        </Button>
      </form>
    </AuthCard>
  );
}