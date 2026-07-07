import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { ExpirationService } from './expiration.service';

@Module({
  imports: [BookingModule],
  providers: [ExpirationService],
  exports: [ExpirationService],
})
export class ExpirationModule {}
