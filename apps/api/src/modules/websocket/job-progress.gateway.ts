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
import { OrganizationService } from '../organization/organization.service';

interface JobSocketData {
  orgId?: string;
}

function resolveWsCorsOrigin(): boolean | string[] {
  const configured = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()).filter(Boolean);
  if ((process.env.NODE_ENV ?? 'development') === 'development') {
    // ngrok URLs change often in local dev — reflect the request origin.
    return true;
  }
  return configured?.length ? configured : ['http://localhost:3000'];
}

@WebSocketGateway({
  cors: { origin: resolveWsCorsOrigin(), credentials: true },
  namespace: '/jobs',
})
export class JobProgressGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(JobProgressGateway.name);

  constructor(
    private jwt: JwtService,
    private orgService: OrganizationService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ??
        client.handshake.headers?.authorization?.replace('Bearer ', '');
      if (!token) {
        client.disconnect();
        return;
      }
      const payload = this.jwt.verify<{ orgId?: string }>(token);
      if (!payload.orgId) {
        this.logger.warn('WebSocket connection rejected: missing orgId in token');
        client.disconnect();
        return;
      }
      (client.data as JobSocketData).orgId = payload.orgId;
    } catch {
      client.disconnect();
    }
  }

  @SubscribeMessage('subscribe')
  async handleSubscribe(client: Socket, jobId: string) {
    const orgId = (client.data as JobSocketData).orgId;
    if (!orgId || !jobId) {
      client.emit('error', { message: 'Unauthorized job subscription' });
      return;
    }

    try {
      await this.orgService.assertJobInOrg(jobId, orgId);
    } catch {
      this.logger.warn(`Rejected subscribe to job:${jobId} for org ${orgId}`);
      client.emit('error', { message: 'Job not found in your organization' });
      return;
    }

    client.join(`job:${jobId}`);
    this.logger.debug(`Client subscribed to job:${jobId} (org ${orgId})`);
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(client: Socket, jobId: string) {
    client.leave(`job:${jobId}`);
  }

  emitProgress(jobId: string, progress: JobProgressEvent) {
    this.server.to(`job:${jobId}`).emit('progress', progress);
  }
}
