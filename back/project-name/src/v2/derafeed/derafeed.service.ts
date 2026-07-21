import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import axios from 'axios';
import { WebSocket } from 'ws';

const BINANCE_REST = 'https://api.binance.com/api/v3';
const BINANCE_WS = 'wss://stream.binance.com:9443/ws';

const RES_MAP: Record<string, string> = {
  '1': '1m', '3': '3m', '5': '5m', '15': '15m', '30': '30m',
  '60': '1h', '120': '2h', '240': '4h', '360': '6h', '720': '12h',
  '1D': '1d', '1W': '1w', '1M': '1M',
};

export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type TickMessage = {
  symbol: string;
  price: number;
  time: number;
};

@Injectable()
export class DerafeedService implements OnModuleDestroy {
  private readonly logger = new Logger(DerafeedService.name);
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private subscribers = new Set<(tick: TickMessage) => void>();
  private lastPrice = 0;
  private lastPriceTime = 0;

  // ─── Historical Klines ─────────────────────────────────────────────

  async getKlines(
    symbol = 'BTCUSDT',
    resolution = '5',
    limit = 300,
    endTime?: number,
  ): Promise<Bar[]> {
    const interval = RES_MAP[resolution] ?? '1m';
    const params: Record<string, string | number> = {
      symbol: symbol.replace('/', '').toUpperCase(),
      interval,
      limit: Math.min(limit, 1000),
    };
    if (endTime) params.endTime = endTime * 1000;

    const url = `${BINANCE_REST}/klines`;
    const res = await axios.get(url, { params, timeout: 8000 });
    const data = res.data as [number, string, string, string, string, string][];

    return data.map(([time, o, h, l, c, v]) => ({
      time,
      open: parseFloat(o),
      high: parseFloat(h),
      low: parseFloat(l),
      close: parseFloat(c),
      volume: parseFloat(v),
    }));
  }

  // ─── Symbol Config ─────────────────────────────────────────────────

  getSymbolInfo(symbol = 'BTCUSDT') {
    return {
      name: symbol.replace('/', '').toUpperCase(),
      full_name: `Binance:${symbol.replace('/', '').toUpperCase()}`,
      ticker: symbol.replace('/', '').toUpperCase(),
      description: `${symbol.replace('USDT', ' / USDT')}`,
      type: 'crypto',
      session: '24x7',
      timezone: 'Etc/UTC',
      exchange: 'Binance',
      minmov: 1,
      pricescale: 100,
      has_intraday: true,
      intraday_multipliers: ['1', '3', '5', '15', '30', '60', '120', '240'],
      supported_resolutions: Object.keys(RES_MAP),
      volume_precision: 4,
      data_status: 'streaming',
    };
  }

  getSupportedResolutions() {
    return Object.keys(RES_MAP);
  }

  // ─── Live Tick Stream ──────────────────────────────────────────────

  subscribeTick(cb: (tick: TickMessage) => void): () => void {
    this.subscribers.add(cb);
    this.ensureConnection();
    return () => {
      this.subscribers.delete(cb);
      if (this.subscribers.size === 0) {
        this.disconnect();
      }
    };
  }

  getLastPrice() {
    return {
      price: this.lastPrice,
      ageSec: this.lastPriceTime ? Math.round((Date.now() - this.lastPriceTime) / 1000) : -1,
    };
  }

  getWsStatus() {
    const rs = this.ws?.readyState;
    return {
      state: rs === WebSocket.OPEN ? 'OPEN' : rs === WebSocket.CONNECTING ? 'CONNECTING' : 'CLOSED',
      subscribers: this.subscribers.size,
      lastPrice: this.lastPrice,
      lastPriceAge: this.lastPriceTime ? Math.round((Date.now() - this.lastPriceTime) / 1000) : -1,
    };
  }

  private ensureConnection() {
    if (this.ws?.readyState === WebSocket.OPEN) return;
    this.connect();
  }

  private connect() {
    const pair = 'btcusdt';
    const url = `${BINANCE_WS}/${pair}@trade`;
    this.logger.log(`[Derafeed] Connecting to ${url}`);

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.on('open', () => {
      this.logger.log('[Derafeed] WS connected');
      this.startPing();
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        // Binance trade stream: { e:"trade", s:"BTCUSDT", p:"64000.00", T: timestamp, ... }
        if (msg.e === 'trade' && msg.p) {
          const price = parseFloat(msg.p);
          const time = msg.T ?? Date.now();
          this.lastPrice = price;
          this.lastPriceTime = Date.now();
          for (const cb of this.subscribers) {
            cb({ symbol: 'BTCUSDT', price, time });
          }
        }
      } catch { /* non-JSON */ }
    });

    ws.on('close', () => {
      this.logger.warn('[Derafeed] WS closed');
      this.stopPing();
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      this.logger.error(`[Derafeed] WS error: ${err.message}`);
    });
  }

  private disconnect() {
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.ws?.close();
    this.ws = null;
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.subscribers.size > 0) this.connect();
    }, 5000);
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState !== WebSocket.OPEN) {
        this.ws?.close();
      }
    }, 30_000);
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  onModuleDestroy() {
    this.disconnect();
  }
}
