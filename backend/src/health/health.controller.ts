import { Controller, Get, Inject } from '@nestjs/common';
import { APP_ENV } from '../config/config.module';
import type { AppEnv } from '../config/env';

@Controller('health')
export class HealthController {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  /** Liveness probe; also reports which instance answered (useful behind a LB). */
  @Get()
  health() {
    return { status: 'ok', instance: this.env.INSTANCE_ID, time: new Date().toISOString() };
  }
}
