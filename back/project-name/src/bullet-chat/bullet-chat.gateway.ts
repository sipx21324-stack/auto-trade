import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import type { BulletView } from './bullet-chat.service';

@WebSocketGateway({
  path: '/bullet-chat-ws',
  cors: { origin: true, credentials: true },
})
export class BulletChatGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(BulletChatGateway.name);

  @WebSocketServer()
  server: Server;

  handleConnection(client: Socket) {
    this.logger.debug(`bullet-chat connected ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.debug(`bullet-chat disconnected ${client.id}`);
  }

  @SubscribeMessage('join')
  handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { symbol?: string },
  ) {
    const symbol = String(body?.symbol ?? '')
      .trim()
      .toUpperCase();
    if (!symbol) return { ok: false };
    // Leave previous symbol rooms
    for (const room of client.rooms) {
      if (room.startsWith('bullet:')) client.leave(room);
    }
    client.join(`bullet:${symbol}`);
    return { ok: true, symbol };
  }

  broadcast(symbol: string, msg: BulletView) {
    this.server?.to(`bullet:${symbol}`).emit('bullet:new', msg);
  }
}
