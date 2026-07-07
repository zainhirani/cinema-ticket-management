/**
 * Domain enums shared across API and Web.
 * Kept as plain const objects (not TS `enum`) so they are safe to import
 * into both a NestJS (CommonJS-ish) and Next.js (ESM/bundled) context.
 */

export const SeatStatus = {
  AVAILABLE: 'AVAILABLE',
  HELD: 'HELD',
  RESERVED: 'RESERVED',
} as const;
export type SeatStatus = (typeof SeatStatus)[keyof typeof SeatStatus];

export const ReservationStatus = {
  CONFIRMED: 'CONFIRMED',
  CANCELLED: 'CANCELLED',
  EXPIRED: 'EXPIRED',
} as const;
export type ReservationStatus = (typeof ReservationStatus)[keyof typeof ReservationStatus];

/** Where a reservation originated. All paths share the same booking logic. */
export const BookingSource = {
  FRONTEND: 'FRONTEND',
  PARTNER: 'PARTNER',
  SIMULATION: 'SIMULATION',
} as const;
export type BookingSource = (typeof BookingSource)[keyof typeof BookingSource];
