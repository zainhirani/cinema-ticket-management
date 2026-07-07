import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ReservationStatus,
  SeatStatus,
  type ReservationDto,
  type SeatDto,
} from '../contracts';
import { PrismaService } from '../prisma/prisma.service';
import { SeatConflictException } from '../common/exceptions/seat-conflict.exception';
import { toReservationDto } from '../common/mappers';
import { SEAT_BROADCASTER, type SeatBroadcaster } from '../realtime/seat-broadcaster';
import type { LockedSeatRow, ReserveSeatsCommand } from './booking.types';

/**
 * THE single source of truth for reserving and releasing seats.
 *
 * Correctness under concurrency (and across multiple API instances) is
 * guaranteed by PostgreSQL:
 *  1. A transaction locks the target seat rows with `SELECT ... FOR UPDATE`
 *     in deterministic (id-sorted) order, so competing transactions queue
 *     instead of racing or deadlocking.
 *  2. Availability is checked only after the lock is held, so a competitor
 *     that was blocked re-reads the committed state and correctly sees the
 *     seat as taken.
 *  3. A partial unique index (`one_active_reservation_per_seat`) is the
 *     last-line backstop: the DB physically rejects a second active hold on a
 *     seat even if application logic had a bug.
 */
@Injectable()
export class BookingService {
  private readonly logger = new Logger(BookingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SEAT_BROADCASTER) private readonly broadcaster: SeatBroadcaster,
  ) {}

  async reserveSeats(command: ReserveSeatsCommand): Promise<ReservationDto> {
    const { userId, seatIds, source, holdSeconds } = command;
    if (seatIds.length === 0) {
      throw new BadRequestException('At least one seat must be selected');
    }

    const isHold = typeof holdSeconds === 'number' && holdSeconds > 0;
    const targetStatus = isHold ? SeatStatus.HELD : SeatStatus.RESERVED;
    const expiresAt = isHold ? new Date(Date.now() + holdSeconds! * 1000) : null;

    const { reservation, seats, showId } = await this.prisma.$transaction(
      async (tx) => {
        // (1) Lock the exact seat rows in a deterministic order.
        const locked = await tx.$queryRaw<LockedSeatRow[]>(
          Prisma.sql`
            SELECT id, label, status, show_id
            FROM seats
            WHERE id = ANY(${seatIds}::uuid[])
            ORDER BY id
            FOR UPDATE
          `,
        );

        // (2a) Every requested seat must exist.
        if (locked.length !== seatIds.length) {
          const foundIds = new Set(locked.map((s) => s.id));
          const missing = seatIds.filter((id) => !foundIds.has(id));
          throw new NotFoundException({
            error: 'SeatNotFound',
            message: `Unknown seat id(s): ${missing.join(', ')}`,
            details: { missingSeatIds: missing },
          });
        }

        // (2b) All seats must belong to the same show.
        const showIds = new Set(locked.map((s) => s.show_id));
        if (showIds.size > 1) {
          throw new BadRequestException('All seats must belong to the same show');
        }
        const resolvedShowId = locked[0].show_id;

        // (2c) Every seat must currently be AVAILABLE.
        const unavailable = locked.filter((s) => s.status !== SeatStatus.AVAILABLE);
        if (unavailable.length > 0) {
          throw new SeatConflictException(
            unavailable.map((s) => s.id),
            unavailable.map((s) => s.label),
          );
        }

        // (3) Create the reservation + join rows + flip seat status atomically.
        const createdReservation = await tx.reservation.create({
          data: {
            userId,
            showId: resolvedShowId,
            source,
            status: ReservationStatus.CONFIRMED,
            expiresAt,
            seats: {
              create: seatIds.map((seatId) => ({ seatId, active: true })),
            },
          },
        });

        await tx.seat.updateMany({
          where: { id: { in: seatIds } },
          data: { status: targetStatus, version: { increment: 1 } },
        });

        return { reservation: createdReservation, seats: locked, showId: resolvedShowId };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        timeout: 15_000,
      },
    );

    // Build the changed-seat payload once and reuse for the response + broadcast.
    const changedSeats: SeatDto[] = seats.map((s) => ({
      id: s.id,
      label: s.label,
      showId,
      status: targetStatus,
    }));

    // Emit AFTER commit so clients never see uncommitted state.
    // The Redis adapter fans these out to every backend instance.
    this.broadcaster.broadcastSeatsUpdated(showId, changedSeats);
    this.broadcaster.broadcastReservationCreated(showId, reservation.id, seatIds);

    this.logger.log(
      `Reserved [${changedSeats.map((s) => s.label).join(', ')}] for user=${userId} source=${source} reservation=${reservation.id}`,
    );

    return toReservationDto(reservation, seats.map((s) => ({ id: s.id, label: s.label })));
  }

  /**
   * Releases the seats held by a reservation (cancellation or expiry) and marks
   * the reservation accordingly. Shared by the cancel endpoint and the
   * expiration sweep so seat-state transitions live in exactly one place.
   */
  async releaseReservation(
    reservationId: string,
    newStatus: typeof ReservationStatus.CANCELLED | typeof ReservationStatus.EXPIRED,
  ): Promise<{ showId: string; releasedSeats: SeatDto[] } | null> {
    const result = await this.prisma.$transaction(async (tx) => {
      const reservation = await tx.reservation.findUnique({
        where: { id: reservationId },
        include: { seats: { where: { active: true } } },
      });
      if (!reservation) {
        throw new NotFoundException({
          error: 'ReservationNotFound',
          message: `Reservation ${reservationId} not found`,
        });
      }
      // Idempotent: already released -> nothing to broadcast.
      if (reservation.status !== ReservationStatus.CONFIRMED) {
        return null;
      }

      const seatIds = reservation.seats.map((rs) => rs.seatId);

      // Lock the seats to serialize against concurrent reservations.
      if (seatIds.length > 0) {
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM seats WHERE id = ANY(${seatIds}::uuid[]) ORDER BY id FOR UPDATE`,
        );
        await tx.seat.updateMany({
          where: { id: { in: seatIds } },
          data: { status: SeatStatus.AVAILABLE, version: { increment: 1 } },
        });
      }

      // Deactivate join rows so the partial unique index frees the seats.
      await tx.reservationSeat.updateMany({
        where: { reservationId },
        data: { active: false },
      });
      await tx.reservation.update({
        where: { id: reservationId },
        data: { status: newStatus },
      });

      const seats = await tx.seat.findMany({ where: { id: { in: seatIds } } });
      return {
        showId: reservation.showId,
        releasedSeats: seats.map((s) => ({
          id: s.id,
          label: s.label,
          showId: s.showId,
          status: s.status as SeatStatus,
        })),
      };
    });

    if (result && result.releasedSeats.length > 0) {
      this.broadcaster.broadcastSeatsUpdated(result.showId, result.releasedSeats);
      this.logger.log(
        `Released reservation=${reservationId} (${newStatus}) seats=[${result.releasedSeats
          .map((s) => s.label)
          .join(', ')}]`,
      );
    }
    return result;
  }
}
