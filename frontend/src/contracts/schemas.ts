import { z } from 'zod';
import { BookingSource } from './enums';

/**
 * Validation schemas shared between the API (request validation) and the Web
 * app (client-side pre-validation). Single source of truth for the contract.
 */

export const reserveSeatsSchema = z.object({
  /** Client-supplied stable user identity. */
  userId: z
    .string()
    .trim()
    .min(1, 'userId is required')
    .max(128, 'userId too long'),
  /** One or more seat ids to reserve. De-duplicated, non-empty. */
  seatIds: z
    .array(z.string().uuid('seatId must be a UUID'))
    .min(1, 'At least one seat must be selected')
    .max(50, 'Cannot reserve more than 50 seats at once')
    // de-duplicate while preserving determinism
    .transform((ids) => Array.from(new Set(ids))),
});
export type ReserveSeatsInput = z.infer<typeof reserveSeatsSchema>;

export const cancelReservationSchema = z.object({
  reservationId: z.string().uuid(),
});

export const simulationConfigSchema = z.object({
  /** Number of concurrent virtual users. Defaults to 100 per the assessment. */
  users: z.number().int().min(1).max(1000).default(100),
  /**
   * How many seats each user attempts. Small numbers => heavy contention,
   * which is the interesting case.
   */
  seatsPerUser: z.number().int().min(1).max(10).default(2),
  /**
   * Restrict attempts to a subset of seat labels to force contention.
   * If omitted, the whole show is used.
   */
  seatPoolSize: z.number().int().min(1).max(50).optional(),
  /** Mix frontend + partner API sources to prove shared logic. */
  mixSources: z.boolean().default(true),
  /** Reset the show (release all seats) before running for a clean baseline. */
  reset: z.boolean().default(true),
});
export type SimulationConfigInput = z.input<typeof simulationConfigSchema>;
export type SimulationConfig = z.infer<typeof simulationConfigSchema>;

export const bookingSourceSchema = z.nativeEnum(BookingSource);
