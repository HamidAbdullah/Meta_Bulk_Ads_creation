import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { JobProgressEvent } from '@bulk-ads/shared';

@WebSocketGateway({
  cors: { origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'], credentials: true },
  namespace: '/jobs',
})
export class JobProgressGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(JobProgressGateway.name);

  constructor(private jwt: JwtService) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ??
        client.handshake.headers?.authorization?.replace('Bearer ', '');
      if (!token) {
        client.disconnect();
        return;
      }
      this.jwt.verify(token);
    } catch {
      client.disconnect();
    }
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(client: Socket, jobId: string) {
    client.join(`job:${jobId}`);
    this.logger.debug(`Client subscribed to job:${jobId}`);
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: Socket, jobId: string) {
    client.leave(`job:${jobId}`);
  }

  emitProgress(jobId: string, progress: JobProgressEvent) {
    this.server.to(`job:${jobId}`).emit('progress', progress);
  }
}
