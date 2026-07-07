import { Injectable, NotFoundException } from '@nestjs/common';
import {
  BookingSource,
  ReservationStatus,
  type ReservationDto,
  type ReserveSeatsInput,
} from '../contracts';
import { BookingService } from '../booking/booking.service';
import { PrismaService } from '../prisma/prisma.service';
import { toReservationDto } from '../common/mappers';

@Injectable()
export class ReservationsService {
  constructor(
    private readonly booking: BookingService,
    private readonly prisma: PrismaService,
  ) {}

  /** Frontend reservation path — delegates to the shared booking domain. */
  create(input: ReserveSeatsInput, holdSeconds?: number): Promise<ReservationDto> {
    return this.booking.reserveSeats({
      userId: input.userId,
      seatIds: input.seatIds,
      source: BookingSource.FRONTEND,
      holdSeconds,
    });
  }

  async get(reservationId: string): Promise<ReservationDto> {
    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: { seats: { include: { seat: true } } },
    });
    if (!reservation) {
      throw new NotFoundException(`Reservation ${reservationId} not found`);
    }
    return toReservationDto(
      reservation,
      reservation.seats.map((rs) => ({ id: rs.seat.id, label: rs.seat.label })),
    );
  }

  /** Cancel a reservation, releasing its seats via the shared release logic. */
  async cancel(reservationId: string): Promise<{ reservationId: string; status: string }> {
    await this.booking.releaseReservation(reservationId, ReservationStatus.CANCELLED);
    return { reservationId, status: ReservationStatus.CANCELLED };
  }
}
