"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/Toast";
import { LanguageProvider } from "@/lib/i18n/context";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <LanguageProvider>
      <ToastProvider>{children}</ToastProvider>
    </LanguageProvider>
  );
}