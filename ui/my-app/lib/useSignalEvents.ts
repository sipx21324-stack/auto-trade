"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { io, type Socket } from "socket.io-client";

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

/**
 * Listens for real-time trade events from the backend via Socket.IO.
 * - signal-alarm: forming candle HA color changed (not yet closed)
 * - signal-confirmed: candle closed with confirmed color change
 * - bet-opened: a pending bet was opened
 */
export function useSignalEvents() {
  const [alarms, setAlarms] = useState<SignalAlarm[]>([]);
  const [confirmedSignals, setConfirmedSignals] = useState<SignalConfirmed[]>([]);
  const [betOpeneds, setBetOpeneds] = useState<BetOpened[]>([]);
  const socketRef = useRef<Socket | null>(null);

  // Clear a specific alarm by resolution
  const clearAlarm = useCallback((resolution: string) => {
    setAlarms((prev) => prev.filter((a) => a.resolution !== resolution));
  }, []);

  // Clear confirmed signal after consuming
  const clearConfirmed = useCallback((signalId: number) => {
    setConfirmedSignals((prev) => prev.filter((s) => s.signalId !== signalId));
  }, []);

  // Clear bet opened after consuming
  const clearBetOpened = useCallback((betId: number) => {
    setBetOpeneds((prev) => prev.filter((b) => b.betId !== betId));
  }, []);

  useEffect(() => {
    const socket = io(WS_BASE, {
      path: "/market-ws",
      transports: ["polling", "websocket"],
    });
    socketRef.current = socket;

    socket.on("signal-alarm", (data: SignalAlarm) => {
      console.log("[SignalEvents] ALARM:", data);
      setAlarms((prev) => {
        // Replace existing alarm for same resolution
        const filtered = prev.filter((a) => a.resolution !== data.resolution);
        return [...filtered, data];
      });
    });

    socket.on("signal-confirmed", (data: SignalConfirmed) => {
      console.log("[SignalEvents] CONFIRMED:", data);
      setConfirmedSignals((prev) => [...prev, data]);
      // Auto-clear alarm for this resolution
      setAlarms((prev) => prev.filter((a) => a.resolution !== data.resolution));
    });

    socket.on("bet-opened", (data: BetOpened) => {
      console.log("[SignalEvents] BET OPENED:", data);
      setBetOpeneds((prev) => [...prev, data]);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return {
    alarms,
    confirmedSignals,
    betOpeneds,
    clearAlarm,
    clearConfirmed,
    clearBetOpened,
  };
}
