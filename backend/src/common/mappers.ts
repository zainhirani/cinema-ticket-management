import type { Reservation, Seat } from '@prisma/client';
import type { ReservationDto, SeatDto } from '../contracts';

export function toSeatDto(seat: Pick<Seat, 'id' | 'label' | 'status' | 'showId'>): SeatDto {
  return {
    id: seat.id,
    label: seat.label,
    status: seat.status,
    showId: seat.showId,
  };
}

export function toReservationDto(
  reservation: Reservation,
  seats: Array<Pick<Seat, 'id' | 'label'>>,
): ReservationDto {
  return {
    reservationId: reservation.id,
    userId: reservation.userId,
    showId: reservation.showId,
    seatIds: seats.map((s) => s.id),
    seatLabels: seats.map((s) => s.label),
    status: reservation.status,
    source: reservation.source,
    timestamp: reservation.createdAt.toISOString(),
    expiresAt: reservation.expiresAt ? reservation.expiresAt.toISOString() : null,
  };
}
