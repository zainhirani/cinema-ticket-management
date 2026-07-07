import { Body, Controller, Post, Query, UseGuards } from '@nestjs/common';
import {
  BookingSource,
  reserveSeatsSchema,
  type ReserveSeatsInput,
} from '../contracts';
import { ApiKeyGuard } from '../common/guards/api-key.guard';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { BookingService } from '../booking/booking.service';

/**
 * Third-party booking API. It authenticates with an API key but otherwise runs
 * the EXACT same booking logic as the frontend path — it just calls
 * BookingService.reserveSeats with source=PARTNER. There is no separate
 * reservation implementation, so double-booking is impossible even when a
 * frontend request and a partner request race for the same seat.
 */
@Controller('partner')
@UseGuards(ApiKeyGuard)
export class PartnerController {
  constructor(private readonly booking: BookingService) {}

  @Post('reservations')
  reserve(
    @Body(new ZodValidationPipe(reserveSeatsSchema)) body: ReserveSeatsInput,
    @Query('holdSeconds') holdSeconds?: string,
  ) {
    const hold = holdSeconds ? Number(holdSeconds) : undefined;
    return this.booking.reserveSeats({
      userId: body.userId,
      seatIds: body.seatIds,
      source: BookingSource.PARTNER,
      holdSeconds: Number.isFinite(hold) ? hold : undefined,
    });
  }
}
