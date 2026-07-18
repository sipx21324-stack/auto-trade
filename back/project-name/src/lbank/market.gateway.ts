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

@WebSocketGateway({ path: "/market-ws" })
export class MarketGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(MarketGateway.name);
  private unsub: (() => void) | null = null;

  @WebSocketServer()
  server: Server;

  afterInit() {
    // Bridge LBank live ticks -> all connected socket.io clients
    this.unsub = this.lbank.subscribeTick("btc_usdt", (tick: TickMessage) => {
      this.server?.emit("btc-price", tick);
    });
    this.logger.log("Market gateway initialized, subscribed to btc_usdt");
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  constructor(private readonly lbank: LBankService) {}

  onModuleDestroy() {
    this.unsub?.();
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
    this.logger.log(`[WS] Emitted signal-alarm: ${data.resolution}m ${data.signalType} @ $${data.price}`);
  }

  emitSignalConfirmed(data: {
    signalId: number;
    resolution: string;
    signalType: string;
    entryPrice: number;
  }) {
    this.server?.emit('signal-confirmed', data);
    this.logger.log(`[WS] Emitted signal-confirmed: #${data.signalId} ${data.resolution}m ${data.signalType}`);
  }

  emitBetOpened(data: {
    betId: number;
    userId: string;
    resolution: string;
    signalType: string;
    entryPrice: number;
  }) {
    this.server?.emit('bet-opened', data);
    this.logger.log(`[WS] Emitted bet-opened: #${data.betId} user=${data.userId} ${data.resolution}m ${data.signalType}`);
  }
}
