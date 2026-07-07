import { Module } from '@nestjs/common';
import { RealtimeModule } from '../realtime/realtime.module';
import { BookingService } from './booking.service';

/**
 * Wraps the shared booking domain. Imports RealtimeModule to obtain the
 * SEAT_BROADCASTER. Exported so Reservations, Partner, Simulation and the
 * expiration sweep all reuse the same BookingService instance.
 */
@Module({
  imports: [RealtimeModule],
  providers: [BookingService],
  exports: [BookingService],
})
export class BookingModule {}
