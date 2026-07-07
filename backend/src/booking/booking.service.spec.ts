import { NotFoundException } from '@nestjs/common';
import { BookingSource, SeatStatus } from '../contracts';
import { BookingService } from './booking.service';
import { SeatConflictException } from '../common/exceptions/seat-conflict.exception';
import type { SeatBroadcaster } from '../realtime/seat-broadcaster';
import type { LockedSeatRow } from './booking.types';

/**
 * Unit tests for the branching logic in BookingService. The DB-level
 * concurrency guarantee itself is exercised by the integration test
 * (booking.concurrency.int-spec.ts) against a real Postgres.
 */
describe('BookingService (unit)', () => {
  const SHOW = 'show-1';

  function makeService(lockedRows: LockedSeatRow[]) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue(lockedRows),
      reservation: {
        create: jest.fn().mockResolvedValue({
          id: 'res-1',
          userId: 'user-1',
          showId: SHOW,
          source: BookingSource.FRONTEND,
          status: 'CONFIRMED',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          expiresAt: null,
        }),
      },
      seat: {
        updateMany: jest.fn().mockResolvedValue({ count: lockedRows.length }),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const broadcaster: jest.Mocked<SeatBroadcaster> = {
      broadcastSeatsUpdated: jest.fn(),
      broadcastReservationCreated: jest.fn(),
    };

    const service = new BookingService(prisma as never, broadcaster);
    return { service, prisma, tx, broadcaster };
  }

  const seatRow = (id: string, label: string, status: string): LockedSeatRow => ({
    id,
    label,
    status,
    show_id: SHOW,
  });

  it('reserves available seats and broadcasts the change', async () => {
    const rows = [
      seatRow('aaaaaaaa-0000-0000-0000-000000000001', 'A1', SeatStatus.AVAILABLE),
      seatRow('aaaaaaaa-0000-0000-0000-000000000002', 'A2', SeatStatus.AVAILABLE),
    ];
    const { service, broadcaster } = makeService(rows);

    const dto = await service.reserveSeats({
      userId: 'user-1',
      seatIds: rows.map((r) => r.id),
      source: BookingSource.FRONTEND,
    });

    expect(dto.reservationId).toBe('res-1');
    expect(dto.seatLabels).toEqual(['A1', 'A2']);
    expect(dto.expiresAt).toBeNull();
    expect(broadcaster.broadcastSeatsUpdated).toHaveBeenCalledTimes(1);
    expect(broadcaster.broadcastReservationCreated).toHaveBeenCalledTimes(1);
  });

  it('throws SeatConflict when any seat is not AVAILABLE', async () => {
    const rows = [
      seatRow('aaaaaaaa-0000-0000-0000-000000000001', 'A1', SeatStatus.AVAILABLE),
      seatRow('aaaaaaaa-0000-0000-0000-000000000002', 'A2', SeatStatus.RESERVED),
    ];
    const { service, broadcaster } = makeService(rows);

    await expect(
      service.reserveSeats({
        userId: 'user-1',
        seatIds: rows.map((r) => r.id),
        source: BookingSource.PARTNER,
      }),
    ).rejects.toBeInstanceOf(SeatConflictException);
    expect(broadcaster.broadcastSeatsUpdated).not.toHaveBeenCalled();
  });

  it('throws NotFound when a requested seat does not exist', async () => {
    const rows = [seatRow('aaaaaaaa-0000-0000-0000-000000000001', 'A1', SeatStatus.AVAILABLE)];
    const { service } = makeService(rows);

    await expect(
      service.reserveSeats({
        userId: 'user-1',
        // request two, only one exists
        seatIds: [
          'aaaaaaaa-0000-0000-0000-000000000001',
          'aaaaaaaa-0000-0000-0000-000000000009',
        ],
        source: BookingSource.FRONTEND,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates a HELD reservation with an expiry when holdSeconds is set', async () => {
    const rows = [seatRow('aaaaaaaa-0000-0000-0000-000000000001', 'A1', SeatStatus.AVAILABLE)];
    const { service, tx } = makeService(rows);
    // reflect the hold in the create mock's return
    tx.reservation.create.mockResolvedValueOnce({
      id: 'res-2',
      userId: 'user-1',
      showId: SHOW,
      source: BookingSource.FRONTEND,
      status: 'CONFIRMED',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2026-01-01T00:05:00.000Z'),
    });

    const dto = await service.reserveSeats({
      userId: 'user-1',
      seatIds: rows.map((r) => r.id),
      source: BookingSource.FRONTEND,
      holdSeconds: 300,
    });

    expect(dto.expiresAt).toBe('2026-01-01T00:05:00.000Z');
    // Seat should be flipped to HELD, not RESERVED.
    expect(tx.seat.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: SeatStatus.HELD }) }),
    );
  });
});
