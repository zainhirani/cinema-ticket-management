import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RedisIoAdapter } from './realtime/redis-io.adapter';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create(AppModule, { bufferLogs: false });

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
    credentials: true,
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  // Request validation is handled per-route by ZodValidationPipe using the
  // shared ./contracts schemas — no class-validator dependency needed.

  // Multi-instance real-time: fan out Socket.IO events via Redis.
  if (env.ENABLE_REDIS_ADAPTER) {
    const redisAdapter = new RedisIoAdapter(app);
    app.useWebSocketAdapter(redisAdapter);
  }

  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');
  new Logger('Bootstrap').log(
    `API [${env.INSTANCE_ID}] listening on :${env.PORT} (redisAdapter=${env.ENABLE_REDIS_ADAPTER})`,
  );
}

void bootstrap();
