import { Module } from '@nestjs/common';
import { BookingModule } from '../booking/booking.module';
import { SeatsModule } from '../seats/seats.module';
import { SimulationController } from './simulation.controller';
import { SimulationService } from './simulation.service';

@Module({
  imports: [BookingModule, SeatsModule],
  controllers: [SimulationController],
  providers: [SimulationService],
  exports: [SimulationService],
})
export class SimulationModule {}
