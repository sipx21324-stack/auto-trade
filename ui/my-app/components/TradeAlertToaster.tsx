"use client";

import { useEffect, useRef, useState } from "react";
import { useSignalEvents } from "@/lib/useSignalEvents";
import { playTradeSound, unlockTradeSound } from "@/lib/trade-sound";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/api-client";

/**
 * Global trade alerts for site + Mini App.
 * Plays terminal sound + toast when the logged-in user's bet opens/closes.
 */
export default function TradeAlertToaster() {
  const { toast } = useToast();
  const { betOpeneds, betCloseds, clearBetOpened, clearBetClosed, alarms } =
    useSignalEvents();
  const [userKey, setUserKey] = useState<string | null>(null);
  const seenOpen = useRef(new Set<number>());
  const seenClose = useRef(new Set<number>());
  const lastAlarmKey = useRef<string>("");

  useEffect(() => {
    const unlock = () => unlockTradeSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get<{ id: number }>("/auth/profile");
        if (!cancelled && res.data?.id) {
          setUserKey(`u:${res.data.id}`);
        }
      } catch {
        if (!cancelled) setUserKey(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userKey) return;
    for (const b of betOpeneds) {
      if (b.userId !== userKey) continue;
      if (seenOpen.current.has(b.betId)) continue;
      seenOpen.current.add(b.betId);
      playTradeSound("open");
      toast(
        `${b.signalType} opened · ${b.resolution}m @ $${Number(b.entryPrice).toLocaleString()}`,
        "success",
      );
      clearBetOpened(b.betId);
    }
  }, [betOpeneds, userKey, toast, clearBetOpened]);

  useEffect(() => {
    if (!userKey) return;
    for (const b of betCloseds) {
      if (b.userId !== userKey) continue;
      if (seenClose.current.has(b.betId)) continue;
      seenClose.current.add(b.betId);
      const pnl = Number(b.realizedPnlUsd ?? 0);
      playTradeSound("close");
      toast(
        `${b.status} · PnL ${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}`,
        pnl >= 0 ? "success" : "error",
      );
      clearBetClosed(b.betId);
    }
  }, [betCloseds, userKey, toast, clearBetClosed]);

  // Soft ping on new forming alarms (all users)
  useEffect(() => {
    if (alarms.length === 0) return;
    const latest = alarms[alarms.length - 1];
    const key = `${latest.resolution}:${latest.timestamp}`;
    if (key === lastAlarmKey.current) return;
    lastAlarmKey.current = key;
    playTradeSound("alarm");
  }, [alarms]);

  return null;
}
