"use client";

import { useState, useTransition, useMemo } from "react";
import {
  requestVerification,
  verifyWithCode,
  type RegisterState,
} from "./actions";
import { AuthCard, FormField, Button, ErrorState } from "@/components/ui";
import PasswordField from "@/components/PasswordField";
import OtpInput from "@/components/OtpInput";
import { useToast } from "@/components/Toast";
import { MailCheck } from "lucide-react";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const [state, setState] = useState<RegisterState>(undefined);
  const [pending, startTransition] = useTransition();
  const [emailValue, setEmailValue] = useState("");
  const [code, setCode] = useState("");
  const { toast } = useToast();

  const emailError = useMemo(() => {
    if (!emailValue) return "";
    if (!EMAIL_RE.test(emailValue)) return "Please enter a valid email address.";
    return "";
  }, [emailValue]);

  const sentEmail = state?.email ?? "";
  const codeComplete = code.length === 6;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);

    if (emailError) return;

    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await requestVerification(undefined, fd);
      if (res) {
        setState(res);
        if (res.error) toast(res.error, "error");
        else if (res.success) toast(res.success, "success");
      }
    });
  }

  function handleCodeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);

    const fd = new FormData();
    fd.set("code", code);
    fd.set("email", sentEmail);
    startTransition(async () => {
      const res = await verifyWithCode(undefined, fd);
      if (res) {
        setState(res);
        if (res.error) toast(res.error, "error");
      }
    });
  }

  /* Step 2 — code entry (or just clicking the email link) */
  if (state?.success) {
    return (
      <AuthCard
        title="Verify your email"
        subtitle={`We sent a 6-digit code to ${sentEmail}.`}
        footer={{ text: "Already verified?", linkHref: "/login", linkLabel: "Sign in" }}
      >
        <div className="flex flex-col items-center gap-5">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/10">
            <MailCheck size={28} className="text-brand-500" />
          </div>

          <form onSubmit={handleCodeSubmit} className="flex w-full flex-col items-center gap-4">
            <OtpInput value={code} onChange={setCode} disabled={pending} autoFocus />

            {state?.error && <ErrorState message={state.error} />}

            <Button
              type="submit"
              loading={pending}
              disabled={!codeComplete}
              className="mt-1"
              size="lg"
            >
              {pending ? "Verifying…" : "Verify & create account"}
            </Button>
          </form>

          <p className="text-center text-xs text-muted">
            Prefer the link? Open the email and click{" "}
            <span className="font-medium text-brand-600">Verify with link</span> — it
            signs you in automatically.
          </p>
        </div>
      </AuthCard>
    );
  }

  /* Step 1 — registration form */
  return (
    <AuthCard
      title="Create your account"
      subtitle="Join AutoTrade and start automating."
      footer={{ text: "Already have an account?", linkHref: "/login", linkLabel: "Sign in" }}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <FormField name="name" type="text" label="Full name" required placeholder="John Doe" />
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

        <PasswordField />

        {state?.error && <ErrorState message={state.error} />}

        <Button type="submit" loading={pending} className="mt-2" size="lg">
          {pending ? "Sending verification…" : "Create account"}
        </Button>
      </form>
    </AuthCard>
  );
}