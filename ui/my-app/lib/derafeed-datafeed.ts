"use client";

/**
 * TradingView UDF datafeed that proxies through our backend (v2/derafeed).
 * Historical klines come from REST, real-time ticks via Socket.IO.
 */

import { io, type Socket } from "socket.io-client";
import { api } from "./api-client";

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? "http://localhost:5000";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OnReadyCb = (config: any) => void;

export function createBackendDatafeed() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let subscriberCb: ((bar: any) => void) | null = null;
  let socket: Socket | null = null;
  let lastBar: { time: number; open: number; high: number; low: number; close: number } | null = null;

  function startStream(symbol: string, interval: string) {
    stopStream();
    socket = io(WS_BASE, {
      path: "/derafeed-ws",
      transports: ["polling", "websocket"],
    });

    socket.on("connect", () => {
      console.debug("[DerafeedDatafeed] WS connected");
    });

    socket.on("tick", (msg: { symbol: string; price: number; time: number }) => {
      if (!subscriberCb) return;
      const now = Math.floor(msg.time / 1000);
      // Snap to bar boundary
      const res = parseInt(interval, 10);
      const periodSec = res > 0 ? res * 60 : 86400;
      const barTime = Math.floor(now / periodSec) * periodSec;

      if (lastBar && lastBar.time === barTime) {
        lastBar.high = Math.max(lastBar.high, msg.price);
        lastBar.low = Math.min(lastBar.low, msg.price);
        lastBar.close = msg.price;
      } else {
        lastBar = {
          time: barTime,
          open: msg.price,
          high: msg.price,
          low: msg.price,
          close: msg.price,
        };
      }
      subscriberCb({ ...lastBar, volume: 0, time: lastBar.time * 1000 });
    });

    socket.on("connect_error", (err) => {
      console.warn("[DerafeedDatafeed] WS error:", err.message);
    });
  }

  function stopStream() {
    socket?.disconnect();
    socket = null;
    subscriberCb = null;
    lastBar = null;
  }

  return {
    onReady: (callback: OnReadyCb) => {
      setTimeout(() => {
        callback({
          supported_resolutions: ["1", "3", "5", "15", "30", "60", "120", "240", "1D", "1W"],
          supports_groupes: false,
          supports_marks: false,
          supports_search: false,
          supports_timescale_marks: false,
        });
      }, 0);
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolveSymbol: (_symbolName: string, onSymbolResolvedCallback: (sym: any) => void) => {
      setTimeout(() => {
        onSymbolResolvedCallback({
          name: "BTCUSDT",
          full_name: "Binance:BTCUSDT",
          ticker: "BTCUSDT",
          description: "BTC / USDT",
          type: "crypto",
          session: "24x7",
          timezone: "Etc/UTC",
          exchange: "Binance",
          minmov: 1,
          pricescale: 100,
          has_intraday: true,
          intraday_multipliers: ["1", "3", "5", "15", "30", "60", "120", "240"],
          supported_resolutions: ["1", "3", "5", "15", "30", "60", "120", "240", "1D", "1W"],
          volume_precision: 4,
          data_status: "streaming",
        });
      }, 0);
    },

    getBars: async (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      symbolInfo: any,
      resolution: string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      periodParams: { from: number; to: number; firstDataRequest: boolean },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onHistoryCallback: (bars: any[], meta: { noData: boolean }) => void,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      _onErrorCallback: (msg: string) => void,
    ) => {
      try {
        const params = new URLSearchParams({
          symbol: symbolInfo.name,
          resolution,
          to: String(periodParams.to),
          countback: "300",
        });
        const res = await api.get(`/v2/derafeed/history?${params}`);
        const data = res.data;

        if (data.s !== "ok" || !data.t) {
          onHistoryCallback([], { noData: true });
          return;
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const bars: any[] = data.t.map((time: number, i: number) => ({
          time: time * 1000,
          open: data.o[i],
          high: data.h[i],
          low: data.l[i],
          close: data.c[i],
          volume: data.v[i],
        }));

        if (bars.length > 0) {
          lastBar = bars[bars.length - 1];
          if (periodParams.firstDataRequest) {
            startStream(symbolInfo.name, resolution);
          }
        }

        onHistoryCallback(bars, { noData: bars.length === 0 });
      } catch (err) {
        console.error("[DerafeedDatafeed] getBars error:", err);
        onHistoryCallback([], { noData: true });
      }
    },

    subscribeBars: (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      symbolInfo: any,
      resolution: string,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onRealtimeCallback: (bar: any) => void,
    ) => {
      subscriberCb = onRealtimeCallback;
      startStream(symbolInfo.name, resolution);
    },

    unsubscribeBars: () => {
      stopStream();
    },

    getServerTime: (callback: (time: number) => void) => {
      callback(Math.floor(Date.now() / 1000));
    },
  };
}
