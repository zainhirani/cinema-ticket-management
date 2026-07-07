import { Body, Controller, Post, Query } from '@nestjs/common';
import { simulationConfigSchema, type SimulationConfigInput } from '../contracts';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { SimulationService } from './simulation.service';

@Controller('simulation')
export class SimulationController {
  constructor(private readonly simulation: SimulationService) {}

  /**
   * Runs the in-process concurrency simulation and returns a report including
   * the double-booking integrity check.
   */
  @Post('run')
  run(
    @Body(new ZodValidationPipe(simulationConfigSchema)) config: SimulationConfigInput,
    @Query('showId') showId?: string,
  ) {
    // ZodValidationPipe already applied defaults; cast is safe.
    return this.simulation.run(config as never, showId);
  }

  /** Release all reservations and reset seats to AVAILABLE (test/demo helper). */
  @Post('reset')
  async reset(@Query('showId') showId?: string) {
    const resolved = await this.simulation.resolveShowId(showId);
    await this.simulation.resetShow(resolved);
    return { showId: resolved, status: 'reset' };
  }
}
