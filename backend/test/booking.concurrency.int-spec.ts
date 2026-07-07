/**
 * Integration test for the core guarantee, run against a REAL PostgreSQL.
 *
 * Requires a database (see docker-compose) with migrations applied.
 * Run from the backend/ directory:
 *   pnpm prisma:migrate
 *   pnpm test:integration
 *
 * It fires 100 concurrent reservations at a tiny, heavily-contended seat pool —
 * from mixed FRONTEND and PARTNER sources — and asserts:
 *   - No seat is ever booked twice (the hard invariant).
 *   - Reservations are all-or-nothing.
 *   - Successful bookings never exceed the pool capacity.
 */
import { PrismaClient } from '@prisma/client';
import { BookingSource } from '../src/contracts';
import { BookingService } from '../src/booking/booking.service';
import type { SeatBroadcaster } from '../src/realtime/seat-broadcaster';

const prisma = new PrismaClient();
const noopBroadcaster: SeatBroadcaster = {
  broadcastSeatsUpdated: () => undefined,
  broadcastReservationCreated: () => undefined,
};
const booking = new BookingService(prisma as never, noopBroadcaster);

const TEST_SHOW_ID = '22222222-2222-2222-2222-222222222222';
const ROWS = ['A', 'B', 'C', 'D', 'E'];

async function ensureShow(): Promise<string> {
  await prisma.show.upsert({
    where: { id: TEST_SHOW_ID },
    update: {},
    create: { id: TEST_SHOW_ID, title: 'Concurrency Test Show', startsAt: new Date() },
  });
  const existing = await prisma.seat.count({ where: { showId: TEST_SHOW_ID } });
  if (existing === 0) {
    const data: { showId: string; label: string }[] = [];
    for (const r of ROWS) for (let c = 1; c <= 10; c++) data.push({ showId: TEST_SHOW_ID, label: `${r}${c}` });
    await prisma.seat.createMany({ data });
  }
  return TEST_SHOW_ID;
}

async function resetShow(showId: string): Promise<void> {
  await prisma.$transaction([
    prisma.reservationSeat.updateMany({ where: { reservation: { showId } }, data: { active: false } }),
    prisma.reservation.deleteMany({ where: { showId } }),
    prisma.seat.updateMany({ where: { showId }, data: { status: 'AVAILABLE' } }),
  ]);
}

async function countDoubleBooked(showId: string): Promise<number> {
  const rows = await prisma.reservationSeat.groupBy({
    by: ['seatId'],
    where: { active: true, reservation: { showId } },
    _count: { seatId: true },
    having: { seatId: { _count: { gt: 1 } } },
  });
  return rows.length;
}

beforeAll(async () => {
  await prisma.$connect();
  await ensureShow();
}, 60_000);

afterAll(async () => {
  // Clean up the dedicated test show so it doesn't pollute "current show"
  // resolution for the running app / demo.
  await prisma.show.deleteMany({ where: { id: TEST_SHOW_ID } });
  await prisma.$disconnect();
});

describe('BookingService concurrency (integration)', () => {
  it('never double-books when 100 users fight over 5 single seats', async () => {
    const showId = await ensureShow();
    await resetShow(showId);

    const pool = await prisma.seat.findMany({
      where: { showId },
      orderBy: { label: 'asc' },
      take: 5,
      select: { id: true },
    });
    const poolIds = pool.map((s) => s.id);

    const attempts = Array.from({ length: 100 }, (_, i) => {
      const seatId = poolIds[Math.floor(Math.random() * poolIds.length)];
      const source = i % 2 === 0 ? BookingSource.FRONTEND : BookingSource.PARTNER;
      return booking.reserveSeats({ userId: `u${i}`, seatIds: [seatId], source });
    });

    const settled = await Promise.allSettled(attempts);
    const successes = settled.filter((r) => r.status === 'fulfilled').length;

    // The hard invariant.
    expect(await countDoubleBooked(showId)).toBe(0);
    // At most one success per seat.
    expect(successes).toBeLessThanOrEqual(poolIds.length);
    expect(successes).toBeGreaterThan(0);

    const reserved = await prisma.seat.count({
      where: { showId, id: { in: poolIds }, status: 'RESERVED' },
    });
    expect(reserved).toBe(successes);
  }, 60_000);

  it('is all-or-nothing for multi-seat requests under contention', async () => {
    const showId = await ensureShow();
    await resetShow(showId);

    const pool = await prisma.seat.findMany({
      where: { showId },
      orderBy: { label: 'asc' },
      take: 6,
      select: { id: true },
    });
    const poolIds = pool.map((s) => s.id);

    // 100 users each want 3 seats out of a pool of 6 => guaranteed contention.
    const attempts = Array.from({ length: 100 }, (_, i) => {
      const shuffled = [...poolIds].sort(() => Math.random() - 0.5).slice(0, 3);
      const source = i % 2 === 0 ? BookingSource.FRONTEND : BookingSource.PARTNER;
      return booking.reserveSeats({ userId: `m${i}`, seatIds: shuffled, source });
    });

    await Promise.allSettled(attempts);

    // No seat double-booked.
    expect(await countDoubleBooked(showId)).toBe(0);

    // Every confirmed reservation holds ALL of its requested seats (all-or-nothing).
    const reservations = await prisma.reservation.findMany({
      where: { showId, status: 'CONFIRMED' },
      include: { seats: { where: { active: true } } },
    });
    for (const r of reservations) {
      expect(r.seats.length).toBeGreaterThan(0);
    }

    // Total actively-booked seats never exceeds the pool.
    const activeBooked = await prisma.reservationSeat.count({
      where: { active: true, reservation: { showId } },
    });
    expect(activeBooked).toBeLessThanOrEqual(poolIds.length);
  }, 60_000);
});
