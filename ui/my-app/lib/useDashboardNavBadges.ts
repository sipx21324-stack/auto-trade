"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { fetchOpenBets } from "@/lib/bets";
import { useSignalEvents } from "@/lib/useSignalEvents";

/**
 * Live badges for mobile bottom nav:
 * - signalAlarm: HA forming / alarm from WS
 * - hasOpenPositions: user has OPEN bets
 */
export function useDashboardNavBadges() {
  const { alarms } = useSignalEvents();
  const [openCount, setOpenCount] = useState(0);

  useEffect(() => {
    let alive = true;
    let userId: string | null = null;
    let intervalId = 0;

    const loadOpens = async () => {
      if (!userId) return;
      try {
        const opens = await fetchOpenBets(userId);
        if (alive) setOpenCount(opens.length);
      } catch {
        /* ignore */
      }
    };

    void (async () => {
      try {
        const res = await api.get<{ id: number }>("/auth/profile");
        if (!alive) return;
        if (res.data?.id) {
          userId = `u:${res.data.id}`;
          await loadOpens();
          intervalId = window.setInterval(() => void loadOpens(), 8_000);
        }
      } catch {
        /* not signed in */
      }
    })();

    return () => {
      alive = false;
      if (intervalId) window.clearInterval(intervalId);
    };
  }, []);

  return {
    signalAlarm: alarms.length > 0,
    hasOpenPositions: openCount > 0,
    openCount,
  };
}
