import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { APP_ENV } from '../config/config.module';
import type { AppEnv } from '../config/env';

/**
 * Owns the Redis connections. Two dedicated clients (pub + sub) are required by
 * the Socket.IO Redis adapter; a third general-purpose client is available for
 * app use (e.g. counters, TTL holds).
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly pub: Redis;
  readonly sub: Redis;
  readonly client: Redis;

  constructor(@Inject(APP_ENV) env: AppEnv) {
    const opts = { maxRetriesPerRequest: null as null, lazyConnect: false };
    this.pub = new Redis(env.REDIS_URL, opts);
    this.sub = this.pub.duplicate();
    this.client = this.pub.duplicate();
    for (const [name, c] of [
      ['pub', this.pub],
      ['sub', this.sub],
      ['client', this.client],
    ] as const) {
      c.on('error', (err) => this.logger.error(`Redis ${name} error: ${err.message}`));
    }
    this.logger.log(`Redis configured at ${env.REDIS_URL}`);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.pub.quit(), this.sub.quit(), this.client.quit()]);
  }
}
