import { Injectable, NotFoundException } from '@nestjs/common';
import { SeatStatus, type AvailabilityDto, type SeatDto } from '../contracts';
import { PrismaService } from '../prisma/prisma.service';
import { toSeatDto } from '../common/mappers';

@Injectable()
export class SeatsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resolves the target show. The assessment has a single show; if no id is
   * supplied we return the earliest-starting show so the frontend needs no
   * hard-coded id.
   */
  async resolveShowId(showId?: string): Promise<string> {
    if (showId) {
      const show = await this.prisma.show.findUnique({ where: { id: showId } });
      if (!show) throw new NotFoundException(`Show ${showId} not found`);
      return show.id;
    }
    const show = await this.prisma.show.findFirst({ orderBy: { startsAt: 'asc' } });
    if (!show) throw new NotFoundException('No show has been seeded');
    return show.id;
  }

  async getSeats(showId?: string): Promise<{ showId: string; seats: SeatDto[] }> {
    const resolved = await this.resolveShowId(showId);
    const seats = await this.prisma.seat.findMany({
      where: { showId: resolved },
      orderBy: { label: 'asc' },
    });
    return { showId: resolved, seats: seats.map(toSeatDto) };
  }

  async getAvailability(showId?: string): Promise<AvailabilityDto> {
    const resolved = await this.resolveShowId(showId);
    const seats = await this.prisma.seat.findMany({
      where: { showId: resolved },
      select: { id: true, status: true },
    });
    const availableSeatIds = seats.filter((s) => s.status === SeatStatus.AVAILABLE).map((s) => s.id);
    return {
      showId: resolved,
      total: seats.length,
      available: availableSeatIds.length,
      held: seats.filter((s) => s.status === SeatStatus.HELD).length,
      reserved: seats.filter((s) => s.status === SeatStatus.RESERVED).length,
      availableSeatIds,
    };
  }
}
