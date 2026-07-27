"use client";

import { useState, useTransition, useMemo, useEffect } from "react";
import {
  requestVerification,
  verifyWithCode,
  resendVerification,
  type RegisterState,
} from "./actions";
import { AuthCard, FormField, Button, ErrorState } from "@/components/ui";
import PasswordField from "@/components/PasswordField";
import OtpInput from "@/components/OtpInput";
import { useToast } from "@/components/Toast";
import { GoogleLoginButton } from "@/components/OAuthButtons";
import { MailCheck } from "lucide-react";
import { t, langMeta, translateError, translateSuccess } from "@/lib/i18n/register";
import { useLanguage } from "@/lib/i18n/context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const { lang } = useLanguage();
  const [state, setState] = useState<RegisterState>(undefined);
  const [pending, startTransition] = useTransition();
  const [emailValue, setEmailValue] = useState("");
  const [sentEmail, setSentEmail] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const { toast } = useToast();

  const dir = langMeta[lang].dir;

  const emailError = useMemo(() => {
    if (!emailValue) return "";
    if (!EMAIL_RE.test(emailValue)) return t(lang, "step1.emailError");
    return "";
  }, [emailValue, lang]);

  const codeComplete = code.length === 6;

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setState(undefined);

    if (emailError) return;

    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await requestVerification(undefined, fd);
      if (!res) return;
      setState(res);
      if (res.cooldownSec) setCooldown(res.cooldownSec);
      if (res.error) {
        toast(translateError(lang, res.error), "error");
        return;
      }
      if (res.email) setSentEmail(res.email);
      if (res.success) toast(translateSuccess(lang, res.success), "success");
    });
  }

  function handleCodeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const fd = new FormData();
    fd.set("code", code);
    fd.set("email", sentEmail);
    startTransition(async () => {
      const res = await verifyWithCode(undefined, fd);
      if (!res) return;
      setState(res);
      if (res.error) toast(translateError(lang, res.error), "error");
    });
  }

  function handleResend() {
    if (!sentEmail || cooldown > 0 || pending) return;
    startTransition(async () => {
      const res = await resendVerification(sentEmail);
      if (!res) return;
      setState(res);
      if (res.cooldownSec) setCooldown(res.cooldownSec);
      if (res.error) toast(translateError(lang, res.error), "error");
      else if (res.success) toast(translateSuccess(lang, res.success), "success");
    });
  }

  /* Step 2 — code entry */
  if (sentEmail) {
    return (
      <AuthCard
        title={t(lang, "step2.title")}
        subtitle={`${t(lang, "step2.subtitlePrefix")} ${sentEmail}. ${t(lang, "step2.subtitleSuffix")}`}
        footer={{ text: t(lang, "step2.footer"), linkHref: "/login", linkLabel: t(lang, "step2.footerLink") }}
        dir={dir}
      >
        <div className="flex flex-col items-center gap-5" dir={dir}>
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/10">
            <MailCheck size={28} className="text-brand-500" />
          </div>

          <form onSubmit={handleCodeSubmit} className="flex w-full flex-col items-center gap-4">
            <OtpInput value={code} onChange={setCode} disabled={pending} autoFocus dir={dir} />

            {state?.error && <ErrorState message={translateError(lang, state.error)} />}

            <Button
              type="submit"
              loading={pending}
              disabled={!codeComplete}
              className="mt-1"
              size="lg"
            >
              {pending ? t(lang, "step2.verifying") : t(lang, "step2.verify")}
            </Button>
          </form>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleResend}
              disabled={pending || cooldown > 0}
              className="text-sm font-medium text-brand-600 transition disabled:cursor-not-allowed disabled:text-muted hover:text-brand-500"
            >
              {cooldown > 0
                ? t(lang, "step2.resendWait", { sec: cooldown })
                : pending
                  ? t(lang, "step2.resending")
                  : t(lang, "step2.resend")}
            </button>

            <p className="text-center text-xs text-muted">
              {t(lang, "step2.preferLink")}{" "}
              <span className="font-medium text-brand-600">{t(lang, "step2.verifyWithLink")}</span>{" "}
              {t(lang, "step2.preferLinkSuffix")}
            </p>
          </div>
        </div>
      </AuthCard>
    );
  }

  /* Step 1 — registration form */
  return (
    <AuthCard
      title={t(lang, "step1.title")}
      subtitle={t(lang, "step1.subtitle")}
      footer={{ text: t(lang, "step1.footer"), linkHref: "/login", linkLabel: t(lang, "step1.footerLink") }}
      dir={dir}
    >
      <div className="mb-4 flex flex-col gap-2" dir={dir}>
        <GoogleLoginButton
          returnTo="/dashboard"
          label={t(lang, "oauth.google")}
        />
        <div className="flex items-center gap-3 py-1 text-[11px] text-muted">
          <span className="h-px flex-1 bg-border-subtle" />
          {t(lang, "oauth.orEmail")}
          <span className="h-px flex-1 bg-border-subtle" />
        </div>
      </div>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" dir={dir}>
        <FormField name="name" type="text" label={t(lang, "step1.name")} required placeholder={t(lang, "step1.namePlaceholder")} />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">{t(lang, "step1.email")}</span>
          <input
            name="email"
            type="email"
            required
            placeholder={t(lang, "step1.emailPlaceholder")}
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

        <PasswordField label={t(lang, "step1.password")} required />

        <Button type="submit" loading={pending} className="mt-2" size="lg">
          {pending ? t(lang, "step1.submitting") : t(lang, "step1.submit")}
        </Button>
      </form>
    </AuthCard>
  );
}
