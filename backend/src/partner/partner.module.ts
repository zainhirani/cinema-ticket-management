import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { PartnerController } from './partner.controller';

@Module({
  imports: [BookingModule],
  controllers: [PartnerController],
})
export class PartnerModule {}
