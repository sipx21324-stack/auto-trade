"use client";

import { useCallback, useSyncExternalStore } from "react";
import { io, type Socket } from "socket.io-client";
import { api } from "./api-client";

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

export interface SignalAlarm {
  resolution: string;
  signalType: string;
  price: number;
  timestamp: string;
  candleTime: string;
}

export interface SignalConfirmed {
  signalId: number;
  resolution: string;
  signalType: string;
  entryPrice: number;
}

export interface BetOpened {
  betId: number;
  userId: string;
  resolution: string;
  signalType: string;
  entryPrice: number;
}

export interface BetClosed {
  betId: number;
  userId: string;
  resolution: string;
  signalType: string;
  entryPrice: number;
  exitPrice: number;
  status: string;
  realizedPnlUsd?: number | null;
  pnlPercentage?: number | null;
}

export interface SignalExited {
  signalId: number;
  resolution: string;
  signalType: string;
  entryPrice: number;
  exitPrice: number;
  exitReason: string;
  pnlPercentage?: number | null;
}

type Store = {
  alarms: SignalAlarm[];
  confirmedSignals: SignalConfirmed[];
  betOpeneds: BetOpened[];
  betCloseds: BetClosed[];
  signalExiteds: SignalExited[];
};

const listeners = new Set<() => void>();
let store: Store = {
  alarms: [],
  confirmedSignals: [],
  betOpeneds: [],
  betCloseds: [],
  signalExiteds: [],
};
let socket: Socket | null = null;
let started = false;

function emit() {
  listeners.forEach((l) => l());
}

function setStore(patch: Partial<Store> | ((prev: Store) => Store)) {
  store = typeof patch === "function" ? patch(store) : { ...store, ...patch };
  emit();
}

function upsertAlarm(data: SignalAlarm) {
  setStore((prev) => {
    const filtered = prev.alarms.filter((a) => a.resolution !== data.resolution);
    return { ...prev, alarms: [...filtered, data] };
  });
}

function removeAlarm(resolution: string) {
  setStore((prev) => ({
    ...prev,
    alarms: prev.alarms.filter((a) => a.resolution !== resolution),
  }));
}

/**
 * Remaining ms until forming candle close.
 * Returns 0 when at/past close — do NOT use this to hide alarms;
 * backend clear / hydrate empty is the source of truth.
 */
export function alarmRemainingMs(alarm: SignalAlarm): number {
  const resolutionMin = parseInt(alarm.resolution, 10) || 30;
  const totalMs = resolutionMin * 60 * 1000;
  const candleStart = new Date(alarm.candleTime).getTime();
  if (Number.isNaN(candleStart)) return 0;
  return Math.max(0, totalMs - (Date.now() - candleStart));
}

async function hydrateAlarms() {
  try {
    const res = await api.get<SignalAlarm[]>("/autotrade-signals/alarms");
    const fromServer = Array.isArray(res.data) ? res.data : [];
    setStore((prev) => ({ ...prev, alarms: fromServer }));
  } catch (err) {
    console.warn("[SignalEvents] hydrate alarms failed:", err);
  }
}

function ensureSocket() {
  if (started) return;
  started = true;

  socket = io(WS_BASE, {
    path: "/market-ws",
    transports: ["polling", "websocket"],
  });

  socket.on("connect", () => {
    console.log("[SignalEvents] connected", socket?.id);
    hydrateAlarms();
  });

  socket.on("connect_error", (err) => {
    console.warn("[SignalEvents] connect_error:", err.message);
  });

  socket.on("signal-alarm", (data: SignalAlarm) => {
    console.log("[SignalEvents] ALARM:", data);
    upsertAlarm(data);
  });

  socket.on(
    "signal-alarm-clear",
    (data: { resolution: string; reason?: string }) => {
      console.log("[SignalEvents] ALARM CLEAR:", data);
      removeAlarm(data.resolution);
    },
  );

  socket.on("signal-confirmed", (data: SignalConfirmed) => {
    console.log("[SignalEvents] CONFIRMED:", data);
    setStore((prev) => ({
      ...prev,
      confirmedSignals: [...prev.confirmedSignals, data],
      alarms: prev.alarms.filter((a) => a.resolution !== data.resolution),
    }));
  });

  socket.on("bet-opened", (data: BetOpened) => {
    console.log("[SignalEvents] BET OPENED:", data);
    setStore((prev) => ({
      ...prev,
      betOpeneds: [...prev.betOpeneds, data],
    }));
  });

  socket.on("bet-closed", (data: BetClosed) => {
    console.log("[SignalEvents] BET CLOSED:", data);
    setStore((prev) => ({
      ...prev,
      betCloseds: [...prev.betCloseds, data],
    }));
  });

  socket.on("signal-exited", (data: SignalExited) => {
    console.log("[SignalEvents] SIGNAL EXITED:", data);
    setStore((prev) => ({
      ...prev,
      signalExiteds: [...prev.signalExiteds, data],
    }));
  });

  setInterval(() => {
    hydrateAlarms();
  }, 10_000);

  hydrateAlarms();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ensureSocket();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Store {
  return store;
}

/**
 * Shared real-time trade events (single Socket.IO connection).
 */
export function useSignalEvents() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const clearAlarm = useCallback((resolution: string) => {
    removeAlarm(resolution);
  }, []);

  const clearConfirmed = useCallback((signalId: number) => {
    setStore((prev) => ({
      ...prev,
      confirmedSignals: prev.confirmedSignals.filter(
        (s) => s.signalId !== signalId,
      ),
    }));
  }, []);

  const clearBetOpened = useCallback((betId: number) => {
    setStore((prev) => ({
      ...prev,
      betOpeneds: prev.betOpeneds.filter((b) => b.betId !== betId),
    }));
  }, []);

  const clearBetClosed = useCallback((betId: number) => {
    setStore((prev) => ({
      ...prev,
      betCloseds: prev.betCloseds.filter((b) => b.betId !== betId),
    }));
  }, []);

  return {
    alarms: state.alarms,
    confirmedSignals: state.confirmedSignals,
    betOpeneds: state.betOpeneds,
    betCloseds: state.betCloseds,
    signalExiteds: state.signalExiteds,
    clearAlarm,
    clearConfirmed,
    clearBetOpened,
    clearBetClosed,
  };
}
