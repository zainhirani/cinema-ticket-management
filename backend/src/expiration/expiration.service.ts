import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { ReservationStatus } from '../contracts';
import { APP_ENV } from '../config/config.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { BookingService } from '../booking/booking.service';

const SWEEP_INTERVAL = 'reservation-expiration-sweep';
const LOCK_KEY = 'cinema:expiration:lock';

/**
 * Periodically releases HELD reservations whose `expiresAt` has passed.
 *
 * Multiple instances run this, so a short-lived Redis lock (SET NX PX) ensures
 * only one instance performs a given sweep — avoiding redundant work. Even
 * without the lock the release is idempotent and transactionally safe; the lock
 * is purely an efficiency/coordination measure.
 */
@Injectable()
export class ExpirationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExpirationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly booking: BookingService,
    private readonly scheduler: SchedulerRegistry,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onModuleInit(): void {
    const intervalMs = this.env.EXPIRATION_SWEEP_SECONDS * 1000;
    const handle = setInterval(() => {
      void this.sweep();
    }, intervalMs);
    this.scheduler.addInterval(SWEEP_INTERVAL, handle);
    this.logger.log(`Expiration sweep every ${this.env.EXPIRATION_SWEEP_SECONDS}s`);
  }

  onModuleDestroy(): void {
    if (this.scheduler.doesExist('interval', SWEEP_INTERVAL)) {
      this.scheduler.deleteInterval(SWEEP_INTERVAL);
    }
  }

  async sweep(): Promise<number> {
    // Try to acquire the sweep lock; skip if another instance holds it.
    const lockTtlMs = Math.max(this.env.EXPIRATION_SWEEP_SECONDS * 1000 - 500, 1000);
    const acquired = await this.redis.client.set(
      LOCK_KEY,
      this.env.INSTANCE_ID,
      'PX',
      lockTtlMs,
      'NX',
    );
    if (acquired !== 'OK') return 0;

    try {
      const expired = await this.prisma.reservation.findMany({
        where: {
          status: ReservationStatus.CONFIRMED,
          expiresAt: { not: null, lte: new Date() },
        },
        select: { id: true },
      });

      let released = 0;
      for (const { id } of expired) {
        const result = await this.booking.releaseReservation(id, ReservationStatus.EXPIRED);
        if (result) released += 1;
      }
      if (released > 0) {
        this.logger.log(`Expired ${released} reservation(s)`);
      }
      return released;
    } catch (err) {
      this.logger.error(`Sweep failed: ${(err as Error).message}`);
      return 0;
    }
  }
}
