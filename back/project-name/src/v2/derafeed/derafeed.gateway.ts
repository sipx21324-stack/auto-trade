import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { DerafeedService } from './derafeed.service';

@WebSocketGateway({
  path: '/derafeed-ws',
  cors: { origin: true, credentials: true },
})
export class DerafeedGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(DerafeedGateway.name);
  private unsub: (() => void) | null = null;

  @WebSocketServer()
  server: Server;

  afterInit() {
    this.logger.log('Derafeed gateway initialized');
  }

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
    // Start the Binance stream when the first client connects
    if (!this.unsub) {
      this.unsub = this.derafeed.subscribeTick((tick) => {
        this.server?.emit('tick', tick);
      });
      this.logger.log('Subscribed to Binance trade stream');
    }
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  constructor(private readonly derafeed: DerafeedService) {}
}