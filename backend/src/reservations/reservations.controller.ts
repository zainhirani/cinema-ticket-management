import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { reserveSeatsSchema, type ReserveSeatsInput } from '../contracts';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { ReservationsService } from './reservations.service';

@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  /**
   * Reserve one or more seats (frontend path).
   * Optional `?holdSeconds=N` creates an auto-expiring hold instead of a
   * permanent reservation.
   */
  @Post()
  create(
    @Body(new ZodValidationPipe(reserveSeatsSchema)) body: ReserveSeatsInput,
    @Query('holdSeconds') holdSeconds?: string,
  ) {
    const hold = holdSeconds ? Number(holdSeconds) : undefined;
    return this.reservations.create(body, Number.isFinite(hold) ? hold : undefined);
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.get(id);
  }

  @Delete(':id')
  cancel(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reservations.cancel(id);
  }
}
