import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { EventEmitter } from 'events';
import { WebSocket } from 'ws';
import { ToobitConfig } from './toobit.config';

export type StreamBookLevel = { price: number; qty: number };

export type StreamDepth = {
  symbol: string;
  bids: StreamBookLevel[];
  asks: StreamBookLevel[];
  ts: number;
};

export type StreamTrade = {
  symbol: string;
  price: number;
  qty: number;
  time: number;
  isBuyerMaker: boolean;
  side: 'buy' | 'sell';
  id?: string;
};

export type StreamMark = {
  symbol: string;
  price: number;
  ts: number;
};

export type StreamTicker = {
  symbol: string;
  last: number;
  high: number;
  low: number;
  open: number;
  volumeBase: number;
  volumeQuote: number;
  change24hPct: number;
  ts: number;
};

type Topic = 'depth' | 'trade' | 'markPrice' | 'realtimes';

const WS_TOPICS: Topic[] = ['depth', 'trade', 'markPrice', 'realtimes'];

/**
 * Upstream Toobit public market WebSocket.
 * Ref-counted per symbol|topic; fans out via EventEmitter for the Socket.IO gateway.
 */
@Injectable()
export class ToobitMarketStreamService
  extends EventEmitter
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ToobitMarketStreamService.name);
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private intentionalClose = false;
  /** `${symbol}|${topic}` → ref count */
  private readonly refs = new Map<string, number>();

  onModuleInit() {
    this.setMaxListeners(100);
  }

  onModuleDestroy() {
    this.intentionalClose = true;
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.teardownSocket();
  }

  /** Retain depth+trade+mark+ticker for a symbol (ref-counted). */
  retainSymbol(symbol: string) {
    const sym = symbol.toUpperCase();
    for (const topic of WS_TOPICS) this.retain(sym, topic);
    this.ensureConnected();
  }

  releaseSymbol(symbol: string) {
    const sym = symbol.toUpperCase();
    for (const topic of WS_TOPICS) this.release(sym, topic);
  }

  private key(symbol: string, topic: Topic) {
    return `${symbol}|${topic}`;
  }

  private retain(symbol: string, topic: Topic) {
    const k = this.key(symbol, topic);
    const next = (this.refs.get(k) ?? 0) + 1;
    this.refs.set(k, next);
    if (next === 1) this.sendSub(symbol, topic, 'sub');
  }

  private release(symbol: string, topic: Topic) {
    const k = this.key(symbol, topic);
    const cur = this.refs.get(k) ?? 0;
    if (cur <= 1) {
      this.refs.delete(k);
      this.sendSub(symbol, topic, 'cancel');
    } else {
      this.refs.set(k, cur - 1);
    }
  }

  private ensureConnected() {
    if (this.ws) return;
    this.connect();
  }

  private wsUrl() {
    const base =
      process.env.TOOBIT_WS_BASE?.trim() || 'wss://stream.toobit.com';
    return `${base.replace(/\/$/, '')}/quote/ws/v1`;
  }

  private connect() {
    this.teardownSocket();
    this.intentionalClose = false;
    const url = this.wsUrl();
    this.logger.log(`[ToobitWS] Connecting ${url}`);
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.on('open', () => {
      if (this.ws !== ws) return;
      this.logger.log(`[ToobitWS] Connected — resubscribing ${this.refs.size} topics`);
      this.startPing();
      for (const k of this.refs.keys()) {
        const [symbol, topic] = k.split('|') as [string, Topic];
        this.sendSub(symbol, topic, 'sub');
      }
    });

    ws.on('message', (raw) => {
      if (this.ws !== ws) return;
      this.handleMessage(raw.toString());
    });

    ws.on('close', (code, reason) => {
      if (this.ws !== ws) return;
      this.logger.warn(
        `[ToobitWS] Closed code=${code} reason=${reason?.toString() ?? ''}`,
      );
      this.stopPing();
      this.ws = null;
      if (!this.intentionalClose && this.refs.size > 0) {
        this.scheduleReconnect();
      }
    });

    ws.on('error', (err) => {
      this.logger.error(`[ToobitWS] Error: ${err.message}`);
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.refs.size > 0) this.connect();
    }, 2_000);
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ ping: Date.now() }));
      }
    }, 20_000);
  }

  private stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private teardownSocket() {
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    try {
      socket.removeAllListeners();
      socket.on('error', () => undefined);
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.terminate();
      }
    } catch {
      /* ignore */
    }
  }

  private sendSub(symbol: string, topic: Topic, event: 'sub' | 'cancel') {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const params: Record<string, unknown> = { binary: false };
    if (topic === 'depth') params.limit = 50;
    this.ws.send(
      JSON.stringify({
        symbol,
        topic,
        event,
        params,
      }),
    );
  }

  private handleMessage(raw: string) {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg?.pong != null || msg?.ping != null) {
      if (msg.ping != null && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ pong: msg.ping }));
      }
      return;
    }

    const topic = String(msg?.topic ?? '');
    const symbol = String(msg?.symbol ?? '').toUpperCase();

    if (topic === 'depth') {
      const row = Array.isArray(msg.data) ? msg.data[0] : msg.data;
      if (!row) return;
      const parseSide = (levels: unknown): StreamBookLevel[] => {
        if (!Array.isArray(levels)) return [];
        return levels
          .map((lv) => {
            const price = Number(Array.isArray(lv) ? lv[0] : lv?.price);
            const qty = Number(Array.isArray(lv) ? lv[1] : lv?.qty);
            return { price, qty };
          })
          .filter((l) => l.price > 0 && l.qty > 0);
      };
      const payload: StreamDepth = {
        symbol: String(row.s ?? symbol).toUpperCase(),
        bids: parseSide(row.b),
        asks: parseSide(row.a),
        ts: Number(row.t ?? msg.sendTime ?? Date.now()) || Date.now(),
      };
      this.emit('depth', payload);
      return;
    }

    if (topic === 'trade') {
      const rows = Array.isArray(msg.data) ? msg.data : msg.data ? [msg.data] : [];
      const trades: StreamTrade[] = [];
      for (const row of rows) {
        const price = Number(row.p ?? row.price ?? 0);
        const qty = Number(row.q ?? row.qty ?? 0);
        const time = Number(row.t ?? row.time ?? Date.now()) || Date.now();
        const buy = row.m === true || row.m === 'true' || row.side === 'buy';
        if (!(price > 0) || !(qty > 0)) continue;
        trades.push({
          symbol: symbol || String(row.s ?? '').toUpperCase(),
          price,
          qty,
          time,
          isBuyerMaker: !buy,
          side: buy ? 'buy' : 'sell',
          id: row.v != null ? String(row.v) : undefined,
        });
      }
      if (trades.length === 0) return;
      if (msg.f === true || msg.f === 'true') {
        this.emit('tradesSnapshot', {
          symbol: trades[0].symbol,
          trades: [...trades].sort((a, b) => b.time - a.time),
        });
      } else {
        for (const payload of trades) this.emit('trade', payload);
      }
      return;
    }

    if (topic === 'markPrice') {
      const row = Array.isArray(msg.data) ? msg.data[0] : msg.data;
      if (!row) return;
      const price = Number(row.markPrice ?? row.p ?? 0);
      if (!(price > 0)) return;
      const payload: StreamMark = {
        symbol: String(row.symbol ?? symbol).toUpperCase(),
        price,
        ts: Number(row.time ?? msg.sendTime ?? Date.now()) || Date.now(),
      };
      this.emit('mark', payload);
      return;
    }

    if (topic === 'realtimes') {
      const row = Array.isArray(msg.data) ? msg.data[0] : msg.data;
      if (!row) return;
      const last = Number(row.c ?? row.close ?? 0);
      const open = Number(row.o ?? row.open ?? 0);
      const change24hPct =
        open > 0 && last > 0 ? ((last - open) / open) * 100 : 0;
      const payload: StreamTicker = {
        symbol: String(row.s ?? symbol).toUpperCase(),
        last,
        high: Number(row.h ?? 0) || 0,
        low: Number(row.l ?? 0) || 0,
        open,
        volumeBase: Number(row.v ?? 0) || 0,
        volumeQuote: Number(row.qv ?? 0) || 0,
        change24hPct,
        ts: Number(row.t ?? msg.sendTime ?? Date.now()) || Date.now(),
      };
      if (payload.last > 0) this.emit('ticker', payload);
    }
  }
}
