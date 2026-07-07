import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { APP_ENV } from '../../config/config.module';
import type { AppEnv } from '../../config/env';

/**
 * Guards the third-party partner API. Partners authenticate with an
 * `x-api-key` header validated against the configured key set.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const key = req.header('x-api-key');
    if (!key || !this.env.PARTNER_API_KEY_SET.has(key)) {
      throw new UnauthorizedException({
        error: 'Unauthorized',
        message: 'Missing or invalid partner API key (x-api-key header).',
      });
    }
    return true;
  }
}
