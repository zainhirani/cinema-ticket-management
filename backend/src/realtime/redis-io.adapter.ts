import { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { ServerOptions, Server } from 'socket.io';
import { RedisService } from '../redis/redis.service';

/**
 * Extends the default Socket.IO adapter to plug in the Redis pub/sub adapter.
 * With this in place, `server.to(room).emit(...)` on ANY instance is delivered
 * to clients connected to EVERY instance — which is what makes real-time seat
 * updates correct behind a load balancer.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private readonly redis: RedisService;

  constructor(app: INestApplicationContext) {
    super(app);
    this.redis = app.get(RedisService);
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const server: Server = super.createIOServer(port, options);
    server.adapter(createAdapter(this.redis.pub, this.redis.sub));
    this.logger.log('Socket.IO Redis adapter installed');
    return server;
  }
}
