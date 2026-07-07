import { ConflictException } from '@nestjs/common';

/**
 * Thrown when one or more requested seats are no longer available.
 * Maps to HTTP 409 with structured details naming the offending seats.
 */
export class SeatConflictException extends ConflictException {
  constructor(unavailableSeatIds: string[], unavailableSeatLabels: string[]) {
    super({
      error: 'SeatConflict',
      message:
        unavailableSeatLabels.length > 0
          ? `Seat(s) no longer available: ${unavailableSeatLabels.join(', ')}`
          : 'One or more requested seats are no longer available',
      details: { unavailableSeatIds, unavailableSeatLabels },
    });
  }
}
