"use client";

import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

type Props = {
  /** When already linked, show a muted “linked” chip instead of CTA. */
  telegramLinked?: boolean;
  className?: string;
};

/**
 * Opens a one-time t.me deep-link so the bot attaches Telegram to the
 * currently logged-in email account (does not create a new user).
 */
export default function ConnectTelegramButton({
  telegramLinked = false,
  className = "",
}: Props) {
  const { lang } = useLanguage();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [linked, setLinked] = useState(telegramLinked);

  if (linked) {
    return (
      <span
        className={`hidden items-center gap-1 rounded-md bg-[#2AABEE]/15 px-2 py-1.5 text-[11px] font-medium text-[#2AABEE] sm:inline-flex ${className}`}
        title={t(lang, "chart.telegramLinkedTitle")}
      >
        <Send size={14} />
        <span className="hidden lg:inline">{t(lang, "chart.telegramLinked")}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      disabled={pending}
      title={t(lang, "chart.telegramConnectTitle")}
      onClick={() => {
        setError("");
        start(async () => {
          try {
            const res = await api.post<{
              alreadyLinked?: boolean;
              deepLink?: string | null;
            }>("/auth/telegram/link-url");
            if (res.data.alreadyLinked) {
              setLinked(true);
              return;
            }
            if (!res.data.deepLink) {
              setError(t(lang, "chart.telegramConnectFail"));
              return;
            }
            window.open(res.data.deepLink, "_blank", "noopener,noreferrer");
          } catch {
            setError(t(lang, "chart.telegramConnectFail"));
          }
        });
      }}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-[#2AABEE] transition hover:bg-[#2AABEE]/15 disabled:opacity-60 ${className}`}
    >
      <Send size={14} />
      <span className="hidden sm:inline">
        {pending
          ? t(lang, "chart.telegramConnecting")
          : t(lang, "chart.telegramConnect")}
      </span>
      {error && (
        <span className="sr-only" role="alert">
          {error}
        </span>
      )}
    </button>
  );
}
