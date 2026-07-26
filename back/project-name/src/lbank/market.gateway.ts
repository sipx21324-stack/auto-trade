import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { LBankService, TickMessage } from './lbank.service';
import { MARKET_SYMBOLS } from './market-symbols';

@WebSocketGateway({
  path: '/market-ws',
  cors: { origin: true, credentials: true },
})
export class MarketGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(MarketGateway.name);
  private unsubBtc: (() => void) | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private pollInFlight = false;

  @WebSocketServer()
  server: Server;

  afterInit() {
    // Keep BTC WS for low-latency desk / autotrade consumers
    this.unsubBtc = this.lbank.subscribeTick('btc_usdt', (tick: TickMessage) => {
      this.emitPrice(tick.symbol, Number(tick.price), tick.ts);
    });

    // Multi-symbol live prices via REST poll (LBank V2 WS omits pair id)
    this.pollTimer = setInterval(() => {
      void this.pollChartTickers();
    }, 2500);
    void this.pollChartTickers();

    this.logger.log(
      `Market gateway initialized — BTC WS + polling ${MARKET_SYMBOLS.length} chart symbols`,
    );
  }

  private emitPrice(symbol: string, price: number, ts?: number) {
    if (!Number.isFinite(price) || price <= 0) return;
    const payload = { symbol, price, ts: ts ?? Date.now() };
    this.server?.emit('market-tick', payload);
    if (symbol === 'btc_usdt') {
      this.server?.emit('btc-price', { price, ts: payload.ts });
    }
  }

  private async pollChartTickers() {
    if (this.pollInFlight) return;
    this.pollInFlight = true;
    try {
      await Promise.all(
        MARKET_SYMBOLS.map(async (s) => {
          try {
            const t = await this.lbank.getTicker(s.id);
            const price = Number(t.price);
            this.emitPrice(s.id, price, t.timestamp);
          } catch (err) {
            this.logger.debug(
              `ticker poll failed ${s.id}: ${(err as Error).message}`,
            );
          }
        }),
      );
    } finally {
      this.pollInFlight = false;
    }
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  constructor(private readonly lbank: LBankService) {}

  onModuleDestroy() {
    this.unsubBtc?.();
    if (this.pollTimer) clearInterval(this.pollTimer);
  }

  // ─── Trade Event Emissions ───────────────────────────────────────────

  emitAlarm(data: {
    resolution: string;
    signalType: string;
    price: number;
    timestamp: string;
    candleTime: string;
  }) {
    this.server?.emit('signal-alarm', data);
    this.logger.log(
      `[WS] Emitted signal-alarm: ${data.resolution}m ${data.signalType} @ $${data.price}`,
    );
  }

  /** Forming HA color reverted (or candle rolled over) — stop showing alarm. */
  emitAlarmClear(data: { resolution: string; reason?: string }) {
    this.server?.emit('signal-alarm-clear', data);
    this.logger.log(
      `[WS] Emitted signal-alarm-clear: ${data.resolution}m${data.reason ? ` (${data.reason})` : ''}`,
    );
  }

  emitSignalConfirmed(data: {
    signalId: number;
    resolution: string;
    signalType: string;
    entryPrice: number;
  }) {
    this.server?.emit('signal-confirmed', data);
    this.logger.log(
      `[WS] Emitted signal-confirmed: #${data.signalId} ${data.resolution}m ${data.signalType}`,
    );
  }

  emitBetOpened(data: {
    betId: number;
    userId: string;
    resolution: string;
    signalType: string;
    entryPrice: number;
  }) {
    this.server?.emit('bet-opened', data);
    this.logger.log(
      `[WS] Emitted bet-opened: #${data.betId} user=${data.userId} ${data.resolution}m ${data.signalType}`,
    );
  }

  emitBetClosed(data: {
    betId: number;
    userId: string;
    resolution: string;
    signalType: string;
    entryPrice: number;
    exitPrice: number;
    status: string;
    realizedPnlUsd?: number | null;
    pnlPercentage?: number | null;
  }) {
    this.server?.emit('bet-closed', data);
    this.logger.log(
      `[WS] Emitted bet-closed: #${data.betId} user=${data.userId} ${data.status}`,
    );
  }

  emitSignalExited(data: {
    signalId: number;
    resolution: string;
    signalType: string;
    entryPrice: number;
    exitPrice: number;
    exitReason: string;
    pnlPercentage?: number | null;
  }) {
    this.server?.emit('signal-exited', data);
    this.logger.log(
      `[WS] Emitted signal-exited: #${data.signalId} ${data.exitReason}`,
    );
  }
}
