import type { BookingSource, ReservationStatus, SeatStatus } from './enums';

/** A seat as exposed over the API (no internal-only fields). */
export interface SeatDto {
  id: string;
  label: string;
  status: SeatStatus;
  showId: string;
}

/** Aggregate availability summary for a show. */
export interface AvailabilityDto {
  showId: string;
  total: number;
  available: number;
  held: number;
  reserved: number;
  availableSeatIds: string[];
}

/** A reservation as returned to clients. Matches the assessment's required fields. */
export interface ReservationDto {
  reservationId: string;
  userId: string;
  showId: string;
  seatIds: string[];
  seatLabels: string[];
  status: ReservationStatus;
  source: BookingSource;
  timestamp: string; // ISO-8601 (createdAt)
  expiresAt: string | null;
}

/** Standard error envelope returned by the API's global exception filter. */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  /** Present on seat conflicts: the seat ids/labels that were unavailable. */
  details?: {
    unavailableSeatIds?: string[];
    unavailableSeatLabels?: string[];
    [key: string]: unknown;
  };
}

/** Result of a single simulated reservation attempt. */
export interface SimulationAttemptResult {
  index: number;
  source: BookingSource;
  userId: string;
  requestedSeatIds: string[];
  success: boolean;
  reservationId?: string;
  status: number;
  error?: string;
}

/** Aggregate report returned by the concurrency simulation. */
export interface SimulationReport {
  totalAttempts: number;
  successes: number;
  conflicts: number;
  otherFailures: number;
  distinctSeatsBooked: number;
  /** THE invariant check — must always be empty for a correct system. */
  doubleBookedSeatIds: string[];
  integrityOk: boolean;
  bySource: Record<BookingSource, { attempts: number; successes: number }>;
  durationMs: number;
  attempts: SimulationAttemptResult[];
}
