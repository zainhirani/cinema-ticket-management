import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from './config/config.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { RealtimeModule } from './realtime/realtime.module';
import { BookingModule } from './booking/booking.module';
import { SeatsModule } from './seats/seats.module';
import { ReservationsModule } from './reservations/reservations.module';
import { PartnerModule } from './partner/partner.module';
import { SimulationModule } from './simulation/simulation.module';
import { ExpirationModule } from './expiration/expiration.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule,
    ScheduleModule.forRoot(),
    PrismaModule,
    RedisModule,
    RealtimeModule,
    BookingModule,
    SeatsModule,
    ReservationsModule,
    PartnerModule,
    SimulationModule,
    ExpirationModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
