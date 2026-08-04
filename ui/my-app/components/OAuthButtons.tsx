"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  completeTotpAction,
  startGoogleOAuth,
} from "@/lib/auth-oauth-actions";
import { telegramWidgetAuthAction } from "@/lib/telegram-widget-action";

declare global {
  interface Window {
    onTelegramAuth?: (user: TelegramWidgetUser) => void;
  }
}

type TelegramWidgetUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
};

const BOT =
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "") ?? "";

export function GoogleLoginButton({
  returnTo = "/dashboard",
  label = "Continue with Google",
  className,
}: {
  returnTo?: string;
  label?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={label || "Continue with Google"}
      onClick={() => start(() => startGoogleOAuth(returnTo))}
      className={
        className ??
        "flex w-full items-center justify-center gap-2 rounded-lg border border-border-strong bg-surface py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-sunken disabled:opacity-60"
      }
    >
      <GoogleIcon />
      {label ? <span>{label}</span> : null}
    </button>
  );
}

export function TelegramLoginButton({
  returnTo = "/dashboard",
}: {
  returnTo?: string;
}) {
  const router = useRouter();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [totp, setTotp] = useState<{ pendingToken: string } | null>(null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!BOT || !host.current) return;

    window.onTelegramAuth = (user) => {
      start(async () => {
        setError("");
        const actionRes = await telegramWidgetAuthAction(user);
        if (actionRes.ok) {
          router.replace(returnTo);
          return;
        }
        if ("requiresTotp" in actionRes && actionRes.requiresTotp) {
          setTotp({ pendingToken: actionRes.pendingToken });
          return;
        }
        if ("error" in actionRes) setError(actionRes.error);
      });
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", BOT);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "8");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    script.setAttribute("data-request-access", "write");
    host.current.innerHTML = "";
    host.current.appendChild(script);

    return () => {
      delete window.onTelegramAuth;
    };
  }, [returnTo, router]);

  if (!BOT) return null;

  if (totp) {
    return (
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await completeTotpAction(totp.pendingToken, code);
            if (res.ok) router.replace(returnTo);
            else if ("error" in res) setError(res.error);
          });
        }}
      >
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Authenticator code"
          className="w-full rounded-lg border border-border-strong bg-transparent px-3 py-2 text-sm text-foreground"
          required
        />
        {error && <p className="text-xs text-loss-500">{error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-lg bg-brand-500 py-2 text-sm font-semibold text-[#09090b]"
        >
          Verify
        </button>
      </form>
    );
  }

  return (
    <div className="space-y-2">
      <div ref={host} className="flex justify-center" />
      {error && <p className="text-center text-xs text-loss-500">{error}</p>}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 33.1 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 16 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 10-2 13.6-5.3l-6.3-5.2C29.3 35.1 26.8 36 24 36c-5.3 0-9.7-3.4-11.3-8.1l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.2-4.2 5.6l6.3 5.2C39.5 36.1 44 30.7 44 24c0-1.2-.1-2.3-.4-3.5z"
      />
    </svg>
  );
}
