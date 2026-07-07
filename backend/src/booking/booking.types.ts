import type { BookingSource } from '../contracts';

/**
 * The single command shape understood by BookingService.reserveSeats.
 * Every reservation path (frontend, partner, simulation) builds one of these,
 * guaranteeing identical business rules and concurrency guarantees.
 */
export interface ReserveSeatsCommand {
  userId: string;
  seatIds: string[];
  source: BookingSource;
  /**
   * When > 0, the reservation is created as a HELD hold that auto-expires after
   * this many seconds. When omitted/0, seats are RESERVED permanently.
   */
  holdSeconds?: number;
}

/** Row shape returned by the FOR UPDATE lock query. */
export interface LockedSeatRow {
  id: string;
  label: string;
  status: string;
  show_id: string;
}
