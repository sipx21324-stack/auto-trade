"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/Toast";
import TradeAlertToaster from "@/components/TradeAlertToaster";
import { LanguageProvider } from "@/lib/i18n/context";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <LanguageProvider>
      <ToastProvider>
        <TradeAlertToaster />
        {children}
      </ToastProvider>
    </LanguageProvider>
  );
}