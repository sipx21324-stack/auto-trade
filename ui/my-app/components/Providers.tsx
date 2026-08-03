"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { ToastProvider } from "@/components/Toast";
import TradeAlertToaster from "@/components/TradeAlertToaster";
import { LanguageProvider } from "@/lib/i18n/context";
import { NotificationsProvider } from "@/lib/notifications";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: 1,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);

  return (
    <NuqsAdapter>
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <NotificationsProvider>
            <ToastProvider>
              <TradeAlertToaster />
              {children}
            </ToastProvider>
          </NotificationsProvider>
        </LanguageProvider>
      </QueryClientProvider>
    </NuqsAdapter>
  );
}
