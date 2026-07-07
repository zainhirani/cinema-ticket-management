import { Controller, Get, Query } from '@nestjs/common';
import { SeatsService } from './seats.service';

@Controller('seats')
export class SeatsController {
  constructor(private readonly seatsService: SeatsService) {}

  /** Retrieve all seats (with their current status) for a show. */
  @Get()
  getSeats(@Query('showId') showId?: string) {
    return this.seatsService.getSeats(showId);
  }

  /** Retrieve aggregate seat availability for a show. */
  @Get('availability')
  getAvailability(@Query('showId') showId?: string) {
    return this.seatsService.getAvailability(showId);
  }
}
