import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import type { WebSocket } from 'ws';

@WebSocketGateway({ path: '/relay' })
export class RelayGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RelayGateway.name);

  handleConnection(client: WebSocket) {
    this.logger.log('WebSocket client connected on /relay');
    client.on('message', (raw: Buffer | string) => {
      const payload = typeof raw === 'string' ? raw : raw.toString('utf8');
      this.logger.log(`Received message on /relay: ${payload}`);
    });
  }

  handleDisconnect() {
    this.logger.log('WebSocket client disconnected from /relay');
  }
}
