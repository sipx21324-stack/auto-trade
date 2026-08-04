import {
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Inject,
  Optional,
  forwardRef,
} from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ToobitService } from './toobit.service';
import {
  ToobitMarketStreamService,
  type StreamDepth,
  type StreamMark,
  type StreamTicker,
  type StreamTrade,
} from './toobit-market-stream.service';
import { BingxService } from '../bingx/bingx.service';
import { MexcService } from '../mexc/mexc.service';
import { BrokerMarketService } from '../markets/broker-market.service';
import {
  isBingxFuturesSymbol,
  normalizeFuturesSymbol,
} from '../markets/futures-symbol';
import type { ExchangeVenue } from '../markets/symbol-normalize';
import { RedisService } from '../redis/redis.service';

type VenueRoute = {
  venue: ExchangeVenue | 'auto';
  exchangeSymbol: string;
  displaySymbol: string;
};

type RestPollState = {
  refs: number;
  timer: NodeJS.Timeout | null;
  inFlight: boolean;
  route: VenueRoute;
  lastTradeIds: Set<string>;
  tradesPrimed: boolean;
};

/**
 * Socket.IO fan-out for futures desk market data.
 * path: /market-ws  namespace: /toobit
 *
 * Maintains display↔exchange alias map so Toobit WS symbols
 * (BTC-SWAP-USDT) fan out to desk rooms (BTC-USDT).
 * Live ticks are write-through to Redis (`mkt:tick:*`).
 */
@WebSocketGateway({
  path: '/market-ws',
  namespace: '/toobit',
  cors: { origin: true, credentials: true },
})
export class ToobitMarketGateway
  implements
    OnModuleInit,
    OnModuleDestroy,
    OnGatewayConnection,
    OnGatewayDisconnect
{
  private readonly logger = new Logger(ToobitMarketGateway.name);
  private readonly roomRefs = new Map<string, number>();
  private readonly restPolls = new Map<string, RestPollState>();
  private readonly clientSymbols = new Map<string, Map<string, number>>();
  /** display → active route */
  private readonly activeRoutes = new Map<string, VenueRoute>();
  /** exchangeSymbol → set of display symbols subscribed */
  private readonly exchangeAliases = new Map<string, Set<string>>();

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly stream: ToobitMarketStreamService,
    private readonly toobit: ToobitService,
    private readonly bingx: BingxService,
    private readonly mexc: MexcService,
    private readonly redis: RedisService,
    @Optional()
    @Inject(forwardRef(() => BrokerMarketService))
    private readonly brokers?: BrokerMarketService,
  ) {}

  onModuleInit() {
    this.stream.on('depth', (d: StreamDepth) => this.fanoutDepth(d));
    this.stream.on('trade', (t: StreamTrade) => this.fanoutTrade(t));
    this.stream.on(
      'tradesSnapshot',
      (p: { symbol: string; trades: StreamTrade[] }) =>
        this.fanoutTradesSnapshot(p),
    );
    this.stream.on('mark', (m: StreamMark) => this.fanoutMark(m));
    this.stream.on('ticker', (t: StreamTicker) => this.fanoutTicker(t));
    this.logger.log(
      'Toobit market gateway ready (path /market-ws namespace /toobit)',
    );
  }

  onModuleDestroy() {
    this.stream.removeAllListeners('depth');
    this.stream.removeAllListeners('trade');
    this.stream.removeAllListeners('tradesSnapshot');
    this.stream.removeAllListeners('mark');
    this.stream.removeAllListeners('ticker');
    for (const st of this.restPolls.values()) {
      if (st.timer) clearInterval(st.timer);
    }
    this.restPolls.clear();
  }

  handleConnection(client: Socket) {
    this.clientSymbols.set(client.id, new Map());
  }

  handleDisconnect(client: Socket) {
    const syms = this.clientSymbols.get(client.id);
    this.clientSymbols.delete(client.id);
    if (!syms) return;
    for (const [sym, refs] of syms) {
      for (let i = 0; i < refs; i++) void this.releaseRoom(sym);
    }
  }

  @SubscribeMessage('subscribe')
  async onSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { symbol?: string },
  ) {
    const display = normalizeFuturesSymbol(
      body?.symbol?.trim() || 'BTC-SWAP-USDT',
    );
    const owned = this.clientSymbols.get(client.id) ?? new Map<string, number>();
    const prev = owned.get(display) ?? 0;
    owned.set(display, prev + 1);
    this.clientSymbols.set(client.id, owned);
    if (prev === 0) {
      await client.join(this.room(display));
      await this.retainRoom(display);
    }
    // Hydrate tick + trades tape for THIS client (tab remount / late join)
    await this.hydrateClient(client, display);
    return { ok: true, symbol: display, refs: prev + 1 };
  }

  @SubscribeMessage('unsubscribe')
  async onUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { symbol?: string },
  ) {
    const display = normalizeFuturesSymbol(body?.symbol?.trim() || '');
    if (!display) return { ok: false };
    const owned = this.clientSymbols.get(client.id);
    const prev = owned?.get(display) ?? 0;
    if (prev <= 0 || !owned) return { ok: true, symbol: display };
    if (prev === 1) {
      owned.delete(display);
      await client.leave(this.room(display));
      await this.releaseRoom(display);
    } else {
      owned.set(display, prev - 1);
    }
    return { ok: true, symbol: display, refs: Math.max(0, prev - 1) };
  }

  /**
   * After admin venue switch: tear down + rebind live transport for any
   * active desk subscription matching this market.
   */
  async reloadLiveRoute(rawSymbol: string): Promise<void> {
    const route = await this.resolveVenue(rawSymbol);
    const targets = new Set<string>();
    if (this.roomRefs.has(route.displaySymbol)) {
      targets.add(route.displaySymbol);
    }
    for (const [display, active] of this.activeRoutes) {
      if (
        display === route.displaySymbol ||
        active.exchangeSymbol === route.exchangeSymbol ||
        active.displaySymbol === route.displaySymbol
      ) {
        targets.add(display);
      }
    }
    // Also match by broker cache aliases when available
    const broker = await this.brokers
      ?.resolveQuoteRoute(rawSymbol)
      .catch(() => null);
    if (broker) {
      for (const alias of broker.cacheSymbols) {
        const n = normalizeFuturesSymbol(alias);
        if (this.roomRefs.has(n)) targets.add(n);
      }
    }
    for (const display of targets) {
      await this.rebindRoom(display);
    }
    if (targets.size) {
      this.logger.log(
        `Live route reloaded for ${[...targets].join(',')} → ${route.venue}:${route.exchangeSymbol}`,
      );
    }
  }

  private room(symbol: string) {
    return `mkt:${symbol}`;
  }

  /** Seed mark/ticker/trades for a joining client (Redis → REST fallback). */
  private async hydrateClient(client: Socket, display: string) {
    const cached = await this.redis.getMarketTick(display);
    if (cached?.mark || cached?.last) {
      client.emit('mark', {
        symbol: display,
        price: cached.mark || cached.last,
        ts: cached.ts,
      });
      if (cached.last > 0) {
        client.emit('ticker', {
          symbol: display,
          last: cached.last,
          high: cached.high ?? 0,
          low: cached.low ?? 0,
          open: 0,
          volumeBase: 0,
          volumeQuote: cached.volumeQuote ?? 0,
          change24hPct: cached.change24hPct ?? 0,
          ts: cached.ts,
        });
      }
    }

    let trades = await this.redis.getMarketTrades(display);
    if (!trades.length) {
      try {
        const route =
          this.activeRoutes.get(display) ?? (await this.resolveVenue(display));
        const fresh = await this.fetchTrades(route);
        if (fresh?.length) {
          trades = fresh.map((t) => ({
            price: t.price,
            qty: t.qty,
            time: t.time,
            isBuyerMaker: t.isBuyerMaker,
            side: t.side,
            id: `${t.time}|${t.price}|${t.qty}|${t.side}`,
          }));
          void this.redis.setMarketTradesSnapshot(display, trades);
        }
      } catch {
        /* ignore */
      }
    }
    if (trades.length) {
      client.emit('tradesSnapshot', { symbol: display, trades });
    }
  }

  private async retainRoom(display: string) {
    const next = (this.roomRefs.get(display) ?? 0) + 1;
    this.roomRefs.set(display, next);
    if (next !== 1) return;
    await this.bindTransport(display);
  }

  private async releaseRoom(display: string) {
    const cur = this.roomRefs.get(display) ?? 0;
    if (cur <= 1) {
      this.roomRefs.delete(display);
      await this.unbindTransport(display);
    } else {
      this.roomRefs.set(display, cur - 1);
    }
  }

  private async rebindRoom(display: string) {
    if (!this.roomRefs.has(display)) return;
    await this.unbindTransport(display);
    await this.bindTransport(display);
  }

  private async bindTransport(display: string) {
    const route = await this.resolveVenue(display);
    this.registerRoute(route);
    const useWs = this.shouldUseWs(route);
    if (useWs) {
      this.stream.retainSymbol(route.exchangeSymbol);
      void this.seedRest(route);
    } else {
      this.startRestPoll(route);
    }
  }

  private async unbindTransport(display: string) {
    const route = this.activeRoutes.get(display);
    this.forceStopRestPoll(display);
    if (route && this.shouldUseWs(route)) {
      this.stream.releaseSymbol(route.exchangeSymbol);
    } else if (!route) {
      // Fallback resolve for release without active route
      const resolved = await this.resolveVenue(display);
      if (this.shouldUseWs(resolved)) {
        this.stream.releaseSymbol(resolved.exchangeSymbol);
      }
    }
    this.unregisterRoute(display);
  }

  private shouldUseWs(route: VenueRoute) {
    return (
      route.venue === 'toobit' ||
      (route.venue === 'auto' && route.exchangeSymbol.includes('-SWAP-'))
    );
  }

  private registerRoute(route: VenueRoute) {
    this.activeRoutes.set(route.displaySymbol, route);
    const ex = route.exchangeSymbol.toUpperCase();
    let set = this.exchangeAliases.get(ex);
    if (!set) {
      set = new Set();
      this.exchangeAliases.set(ex, set);
    }
    set.add(route.displaySymbol);
    // Also alias normalized forms
    const normEx = normalizeFuturesSymbol(ex);
    if (normEx !== ex) {
      let s2 = this.exchangeAliases.get(normEx);
      if (!s2) {
        s2 = new Set();
        this.exchangeAliases.set(normEx, s2);
      }
      s2.add(route.displaySymbol);
    }
  }

  private unregisterRoute(display: string) {
    const route = this.activeRoutes.get(display);
    this.activeRoutes.delete(display);
    if (!route) return;
    for (const [ex, set] of this.exchangeAliases) {
      set.delete(display);
      if (set.size === 0) this.exchangeAliases.delete(ex);
    }
  }

  private async resolveVenue(raw: string): Promise<VenueRoute> {
    const displaySymbol = normalizeFuturesSymbol(raw);
    const route = await this.brokers
      ?.resolveQuoteRoute(raw)
      .catch(() => null);
    if (route) {
      return {
        venue: route.venue,
        exchangeSymbol: route.exchangeSymbol,
        displaySymbol,
      };
    }
    if (isBingxFuturesSymbol(displaySymbol)) {
      return {
        venue: 'bingx',
        exchangeSymbol: displaySymbol,
        displaySymbol,
      };
    }
    if (displaySymbol.includes('-SWAP-')) {
      return {
        venue: 'toobit',
        exchangeSymbol: displaySymbol,
        displaySymbol,
      };
    }
    return {
      venue: 'auto',
      exchangeSymbol: displaySymbol,
      displaySymbol,
    };
  }

  /** Resolve all desk rooms that should receive an upstream exchange event. */
  private displaysForExchange(exchangeSymbol: string): string[] {
    const up = exchangeSymbol.toUpperCase();
    const out = new Set<string>();
    const add = (s: string) => {
      if (this.roomRefs.has(s) || this.activeRoutes.has(s)) out.add(s);
    };
    const mapped = this.exchangeAliases.get(up);
    if (mapped) for (const d of mapped) add(d);
    const norm = normalizeFuturesSymbol(up);
    const mappedNorm = this.exchangeAliases.get(norm);
    if (mappedNorm) for (const d of mappedNorm) add(d);
    add(up);
    add(norm);
    // Fallback: any active route whose exchange matches
    for (const [display, route] of this.activeRoutes) {
      if (route.exchangeSymbol.toUpperCase() === up) add(display);
    }
    if (out.size === 0) out.add(norm);
    return [...out];
  }

  private fanoutDepth(d: StreamDepth) {
    for (const display of this.displaysForExchange(d.symbol)) {
      this.server?.to(this.room(display)).emit('depth', {
        symbol: display,
        bids: d.bids,
        asks: d.asks,
        ts: d.ts,
      });
      const bid = d.bids?.[0]?.price;
      const ask = d.asks?.[0]?.price;
      void this.redis.setMarketTick(display, {
        bid,
        ask,
        last: bid && ask ? (bid + ask) / 2 : bid || ask,
        ts: d.ts,
        venue: this.activeRoutes.get(display)?.venue,
      });
    }
  }

  private fanoutTrade(t: StreamTrade) {
    for (const display of this.displaysForExchange(t.symbol)) {
      const payload = {
        symbol: display,
        price: t.price,
        qty: t.qty,
        time: t.time,
        isBuyerMaker: t.isBuyerMaker,
        side: t.side,
        id: t.id,
      };
      this.server?.to(this.room(display)).emit('trade', payload);
      void this.redis.setMarketTick(display, {
        last: t.price,
        ts: t.time,
        venue: this.activeRoutes.get(display)?.venue,
      });
      void this.redis.pushMarketTrade(display, {
        price: t.price,
        qty: t.qty,
        time: t.time,
        isBuyerMaker: t.isBuyerMaker,
        side: t.side,
        id: t.id,
      });
    }
  }

  private fanoutTradesSnapshot(p: { symbol: string; trades: StreamTrade[] }) {
    for (const display of this.displaysForExchange(p.symbol)) {
      const trades = p.trades.map((t) => ({
        price: t.price,
        qty: t.qty,
        time: t.time,
        isBuyerMaker: t.isBuyerMaker,
        side: t.side,
        id: t.id,
      }));
      this.server?.to(this.room(display)).emit('tradesSnapshot', {
        symbol: display,
        trades,
      });
      void this.redis.setMarketTradesSnapshot(display, trades);
      const top = p.trades[0];
      if (top?.price > 0) {
        void this.redis.setMarketTick(display, {
          last: top.price,
          ts: top.time,
        });
      }
    }
  }

  private fanoutMark(m: StreamMark) {
    for (const display of this.displaysForExchange(m.symbol)) {
      this.server?.to(this.room(display)).emit('mark', {
        symbol: display,
        price: m.price,
        ts: m.ts,
      });
      void this.redis.setMarketTick(display, {
        mark: m.price,
        last: m.price,
        ts: m.ts,
        venue: this.activeRoutes.get(display)?.venue,
      });
    }
  }

  private fanoutTicker(t: StreamTicker) {
    for (const display of this.displaysForExchange(t.symbol)) {
      this.server?.to(this.room(display)).emit('ticker', {
        symbol: display,
        last: t.last,
        high: t.high,
        low: t.low,
        open: t.open,
        volumeBase: t.volumeBase,
        volumeQuote: t.volumeQuote,
        change24hPct: t.change24hPct,
        ts: t.ts,
      });
      void this.redis.setMarketTick(display, {
        last: t.last,
        high: t.high,
        low: t.low,
        change24hPct: t.change24hPct,
        volumeQuote: t.volumeQuote,
        ts: t.ts,
        venue: this.activeRoutes.get(display)?.venue,
      });
    }
  }

  private startRestPoll(route: VenueRoute) {
    const key = route.displaySymbol;
    const existing = this.restPolls.get(key);
    if (existing) {
      existing.refs += 1;
      existing.route = route;
      return;
    }
    const state: RestPollState = {
      refs: 1,
      timer: null,
      inFlight: false,
      route,
      lastTradeIds: new Set(),
      tradesPrimed: false,
    };
    state.timer = setInterval(() => void this.pollRest(key), 400);
    this.restPolls.set(key, state);
    void this.pollRest(key);
  }

  private forceStopRestPoll(display: string) {
    const st = this.restPolls.get(display);
    if (!st) return;
    if (st.timer) clearInterval(st.timer);
    this.restPolls.delete(display);
  }

  private stopRestPoll(display: string) {
    const st = this.restPolls.get(display);
    if (!st) return;
    st.refs -= 1;
    if (st.refs > 0) return;
    this.forceStopRestPoll(display);
  }

  private async seedRest(route: VenueRoute) {
    try {
      const depth = await this.fetchDepth(route);
      if (depth) {
        this.server?.to(this.room(route.displaySymbol)).emit('depth', {
          ...depth,
          symbol: route.displaySymbol,
        });
      }
      const mark = await this.fetchMark(route);
      if (mark > 0) {
        this.server?.to(this.room(route.displaySymbol)).emit('mark', {
          symbol: route.displaySymbol,
          price: mark,
          ts: Date.now(),
        });
        void this.redis.setMarketTick(route.displaySymbol, {
          mark,
          last: mark,
          venue: String(route.venue),
        });
      }
    } catch {
      /* best effort */
    }
  }

  private async pollRest(display: string) {
    const st = this.restPolls.get(display);
    if (!st || st.inFlight) return;
    st.inFlight = true;
    try {
      const route = st.route;
      const [depth, mark, trades] = await Promise.all([
        this.fetchDepth(route),
        this.fetchMark(route),
        this.fetchTrades(route),
      ]);
      if (depth) {
        this.server?.to(this.room(display)).emit('depth', {
          ...depth,
          symbol: display,
        });
        const bid = depth.bids?.[0]?.price;
        const ask = depth.asks?.[0]?.price;
        void this.redis.setMarketTick(display, {
          bid,
          ask,
          last: bid && ask ? (bid + ask) / 2 : bid || ask,
          venue: String(route.venue),
        });
      }
      if (mark > 0) {
        this.server?.to(this.room(display)).emit('mark', {
          symbol: display,
          price: mark,
          ts: Date.now(),
        });
        void this.redis.setMarketTick(display, {
          mark,
          last: mark,
          venue: String(route.venue),
        });
      }
      if (trades?.length) {
        if (!st.tradesPrimed) {
          for (const tr of trades) {
            st.lastTradeIds.add(`${tr.time}|${tr.price}|${tr.qty}|${tr.side}`);
          }
          this.server?.to(this.room(display)).emit('tradesSnapshot', {
            symbol: display,
            trades,
          });
          void this.redis.setMarketTradesSnapshot(display, trades);
          st.tradesPrimed = true;
        } else {
          const fresh = [...trades]
            .reverse()
            .filter((tr) => {
              const id = `${tr.time}|${tr.price}|${tr.qty}|${tr.side}`;
              if (st.lastTradeIds.has(id)) return false;
              st.lastTradeIds.add(id);
              return true;
            });
          for (const tr of fresh) {
            this.server?.to(this.room(display)).emit('trade', {
              symbol: display,
              ...tr,
              id: `${tr.time}|${tr.price}|${tr.qty}|${tr.side}`,
            });
            void this.redis.setMarketTick(display, {
              last: tr.price,
              venue: String(route.venue),
            });
            void this.redis.pushMarketTrade(display, {
              price: tr.price,
              qty: tr.qty,
              time: tr.time,
              isBuyerMaker: tr.isBuyerMaker,
              side: tr.side,
              id: `${tr.time}|${tr.price}|${tr.qty}|${tr.side}`,
            });
          }
        }
        if (st.lastTradeIds.size > 400) {
          st.lastTradeIds = new Set([...st.lastTradeIds].slice(-200));
        }
      }
    } catch (e) {
      this.logger.debug(
        `rest poll ${display}: ${(e as Error).message ?? e}`,
      );
    } finally {
      st.inFlight = false;
    }
  }

  private async fetchDepth(route: VenueRoute) {
    if (route.venue === 'bingx') {
      return this.bingx.getDepth(route.exchangeSymbol, 50);
    }
    if (route.venue === 'mexc') {
      if (isBingxFuturesSymbol(route.displaySymbol)) {
        return this.bingx.getDepth(route.displaySymbol, 50);
      }
      return null;
    }
    return this.toobit.getSpotDepth(route.exchangeSymbol, 50);
  }

  private async fetchMark(route: VenueRoute): Promise<number> {
    try {
      if (route.venue === 'bingx') {
        return await this.bingx.getMarkPrice(route.exchangeSymbol);
      }
      if (route.venue === 'mexc') {
        const t = await this.mexc.getContractTicker(route.exchangeSymbol);
        return Number(t.last) || 0;
      }
      return await this.toobit.getMarkPrice(route.exchangeSymbol);
    } catch {
      return 0;
    }
  }

  private async fetchTrades(route: VenueRoute) {
    try {
      if (route.venue === 'bingx') {
        const res = await this.bingx.getRecentTrades(route.exchangeSymbol, 30);
        return res.trades;
      }
      if (route.venue === 'mexc') return [];
      const res = await this.toobit.getRecentTrades(route.exchangeSymbol, 30);
      return res.trades;
    } catch {
      return [];
    }
  }
}
