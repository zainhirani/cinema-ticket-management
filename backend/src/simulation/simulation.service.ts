import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  BookingSource,
  SeatStatus,
  type SimulationAttemptResult,
  type SimulationConfig,
  type SimulationReport,
} from '../contracts';
import { PrismaService } from '../prisma/prisma.service';
import { SeatsService } from '../seats/seats.service';
import { BookingService } from '../booking/booking.service';
import { SeatConflictException } from '../common/exceptions/seat-conflict.exception';

/**
 * In-process high-concurrency simulation. Fires N reservation attempts at the
 * same small pool of seats simultaneously through the SHARED BookingService,
 * tagging attempts as FRONTEND or PARTNER to prove the source doesn't matter.
 * Afterwards it runs a DB integrity check that must find zero double-booked
 * seats.
 *
 * A separate standalone script (scripts/simulate.ts) drives the same load over
 * real HTTP through the load balancer to prove correctness across instances.
 */
@Injectable()
export class SimulationService {
  private readonly logger = new Logger(SimulationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly seats: SeatsService,
    private readonly booking: BookingService,
  ) {}

  resolveShowId(showId?: string): Promise<string> {
    return this.seats.resolveShowId(showId);
  }

  /** Releases every reservation for a show and resets all seats to AVAILABLE. */
  async resetShow(showId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.reservationSeat.updateMany({
        where: { reservation: { showId } },
        data: { active: false },
      }),
      this.prisma.reservation.deleteMany({ where: { showId } }),
      this.prisma.seat.updateMany({
        where: { showId },
        data: { status: SeatStatus.AVAILABLE, version: { increment: 1 } },
      }),
    ]);
  }

  async run(config: SimulationConfig, showId?: string): Promise<SimulationReport> {
    const resolvedShowId = await this.seats.resolveShowId(showId);

    if (config.reset) {
      await this.resetShow(resolvedShowId);
    }

    const allSeats = await this.prisma.seat.findMany({
      where: { showId: resolvedShowId },
      orderBy: { label: 'asc' },
      select: { id: true },
    });
    const poolSize = Math.min(config.seatPoolSize ?? allSeats.length, allSeats.length);
    const pool = allSeats.slice(0, poolSize).map((s) => s.id);

    // Build the attempt plan up-front so we can fire them all at once.
    const plans = Array.from({ length: config.users }, (_, index) => {
      const source =
        config.mixSources && index % 2 === 1 ? BookingSource.PARTNER : BookingSource.FRONTEND;
      return {
        index,
        source,
        userId: `sim-user-${index}`,
        seatIds: this.pickSeats(pool, config.seatsPerUser),
      };
    });

    const started = Date.now();
    // Fire ALL attempts concurrently — this is the contention test.
    const settled = await Promise.allSettled(
      plans.map((p) =>
        this.booking.reserveSeats({
          userId: p.userId,
          seatIds: p.seatIds,
          source: p.source,
        }),
      ),
    );
    const durationMs = Date.now() - started;

    const attempts: SimulationAttemptResult[] = settled.map((res, i) => {
      const plan = plans[i];
      if (res.status === 'fulfilled') {
        return {
          index: plan.index,
          source: plan.source,
          userId: plan.userId,
          requestedSeatIds: plan.seatIds,
          success: true,
          reservationId: res.value.reservationId,
          status: 201,
        };
      }
      const reason = res.reason as unknown;
      const isConflict = reason instanceof SeatConflictException;
      return {
        index: plan.index,
        source: plan.source,
        userId: plan.userId,
        requestedSeatIds: plan.seatIds,
        success: false,
        status: isConflict ? 409 : 500,
        error: reason instanceof Error ? reason.message : String(reason),
      };
    });

    return this.buildReport(resolvedShowId, attempts, durationMs);
  }

  /** The integrity check: query for any seat with more than one active hold. */
  private async buildReport(
    showId: string,
    attempts: SimulationAttemptResult[],
    durationMs: number,
  ): Promise<SimulationReport> {
    const doubleBooked = await this.prisma.$queryRaw<Array<{ seat_id: string }>>(
      Prisma.sql`
        SELECT rs.seat_id
        FROM reservation_seats rs
        JOIN reservations r ON r.id = rs.reservation_id
        WHERE rs.active = true AND r.show_id = ${showId}::uuid
        GROUP BY rs.seat_id
        HAVING count(*) > 1
      `,
    );
    const doubleBookedSeatIds = doubleBooked.map((r) => r.seat_id);

    const activeBooked = await this.prisma.reservationSeat.count({
      where: { active: true, reservation: { showId } },
    });

    const bySource = {
      [BookingSource.FRONTEND]: { attempts: 0, successes: 0 },
      [BookingSource.PARTNER]: { attempts: 0, successes: 0 },
      [BookingSource.SIMULATION]: { attempts: 0, successes: 0 },
    };
    for (const a of attempts) {
      bySource[a.source].attempts += 1;
      if (a.success) bySource[a.source].successes += 1;
    }

    const successes = attempts.filter((a) => a.success).length;
    const conflicts = attempts.filter((a) => !a.success && a.status === 409).length;
    const otherFailures = attempts.filter((a) => !a.success && a.status !== 409).length;

    const report: SimulationReport = {
      totalAttempts: attempts.length,
      successes,
      conflicts,
      otherFailures,
      distinctSeatsBooked: activeBooked,
      doubleBookedSeatIds,
      integrityOk: doubleBookedSeatIds.length === 0,
      bySource,
      durationMs,
      attempts,
    };

    this.logger.log(
      `Simulation: ${successes} ok / ${conflicts} conflicts / ${otherFailures} errors in ${durationMs}ms — integrityOk=${report.integrityOk}`,
    );
    return report;
  }

  private pickSeats(pool: string[], count: number): string[] {
    const n = Math.min(count, pool.length);
    const copy = [...pool];
    const picked: string[] = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(Math.random() * copy.length);
      picked.push(copy.splice(idx, 1)[0]);
    }
    return picked;
  }
}
