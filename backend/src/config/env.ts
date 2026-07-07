/**
 * Centralized, validated environment configuration.
 * Fails fast at boot if something required is missing/malformed.
 */
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  /** Comma-separated list of valid partner API keys. */
  PARTNER_API_KEYS: z.string().default('partner-dev-key'),
  /** CORS origin for the web app. */
  CORS_ORIGIN: z.string().default('*'),
  /** Default hold duration (seconds) when a reservation is created as a hold. */
  RESERVATION_HOLD_SECONDS: z.coerce.number().int().positive().default(300),
  /** How often the expiration sweep runs (seconds). */
  EXPIRATION_SWEEP_SECONDS: z.coerce.number().int().positive().default(15),
  /** Identifies this instance in logs / events (useful behind a load balancer). */
  INSTANCE_ID: z.string().default(`api-${process.pid}`),
  /** Enable Socket.IO Redis adapter (needed for multi-instance). */
  ENABLE_REDIS_ADAPTER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type AppEnv = z.infer<typeof envSchema> & { PARTNER_API_KEY_SET: Set<string> };

let cached: AppEnv | null = null;

export function loadEnv(): AppEnv {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const keySet = new Set(
    parsed.data.PARTNER_API_KEYS.split(',')
      .map((k) => k.trim())
      .filter(Boolean),
  );
  cached = { ...parsed.data, PARTNER_API_KEY_SET: keySet };
  return cached;
}

export const ENV = 'ENV_TOKEN';
