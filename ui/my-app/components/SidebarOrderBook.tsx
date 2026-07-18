"use client";

import { useState, useEffect } from "react";
import { fetchActiveSignals } from "@/lib/signals";
import { LoadingState } from "@/components/ui";
import OrderBookPanel from "./OrderBookPanel";

/** Resolves the currently active signal id, then delegates to OrderBookPanel. */
export default function SidebarOrderBook() {
  const [signalId, setSignalId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const activeSignals = await fetchActiveSignals();
        const signal = activeSignals[0];
        if (signal) setSignalId(signal.id);
      } catch (err) {
        console.error("Failed to fetch signal:", err);
      } finally {
        setLoading(false);
      }
    };

    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, []);

  if (loading) return <LoadingState label="Loading order book…" />;

  return <OrderBookPanel signalId={signalId} />;
}
