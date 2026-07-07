import { Module } from '@nestjs/common';
import { SeatsGateway } from './seats.gateway';
import { SEAT_BROADCASTER } from './seat-broadcaster';

/**
 * Provides the Socket.IO gateway and exposes it under the SEAT_BROADCASTER
 * token so the booking domain can publish updates without a Socket.IO import.
 */
@Module({
  providers: [SeatsGateway, { provide: SEAT_BROADCASTER, useExisting: SeatsGateway }],
  exports: [SeatsGateway, SEAT_BROADCASTER],
})
export class RealtimeModule {}
