import type { SeatDto } from '../contracts';

export const SEAT_BROADCASTER = 'SEAT_BROADCASTER';

/**
 * Abstraction the booking domain uses to publish seat changes without
 * depending on Socket.IO directly. The RealtimeModule provides the concrete
 * implementation (the gateway), whose broadcasts fan out to every backend
 * instance via the Redis adapter.
 */
export interface SeatBroadcaster {
  broadcastSeatsUpdated(showId: string, seats: SeatDto[]): void;
  broadcastReservationCreated(showId: string, reservationId: string, seatIds: string[]): void;
}
