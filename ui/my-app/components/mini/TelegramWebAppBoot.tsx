"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { telegramAuthAction } from "@/lib/auth-oauth-actions";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        ready: () => void;
        expand: () => void;
        initData: string;
        themeParams?: Record<string, string>;
        setHeaderColor?: (c: string) => void;
        setBackgroundColor?: (c: string) => void;
      };
    };
  }
}

export default function TelegramWebAppBoot({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-web-app.js";
    script.async = true;
    script.onload = () => {
      const wa = window.Telegram?.WebApp;
      wa?.ready();
      wa?.expand();
      wa?.setHeaderColor?.("#0b0d12");
      wa?.setBackgroundColor?.("#0b0d12");

      const initData = wa?.initData ?? "";
      if (!initData) {
        // Browser preview outside Telegram — allow shell
        setReady(true);
        return;
      }

      void (async () => {
        const res = await telegramAuthAction(initData);
        if (res.ok) {
          setReady(true);
          router.refresh();
          return;
        }
        if ("requiresTotp" in res && res.requiresTotp) {
          setError("Authenticator required — open Profile on the website first.");
          setReady(true);
          return;
        }
        setError("error" in res ? res.error : "Telegram auth failed");
        setReady(true);
      })();
    };
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [router]);

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#0b0d12] text-sm text-white/60">
        Opening CELORAX…
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="bg-amber-500/15 px-3 py-2 text-center text-[11px] text-amber-200">
          {error}
        </div>
      )}
      {children}
    </>
  );
}
