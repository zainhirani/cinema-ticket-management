import { Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import {
  SOCKET_EVENTS,
  type JoinShowPayload,
  type SeatDto,
  type SeatsUpdatedPayload,
} from '../contracts';
import { APP_ENV } from '../config/config.module';
import type { AppEnv } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { toSeatDto } from '../common/mappers';
import type { SeatBroadcaster } from './seat-broadcaster';

/** Room name for a show's seat updates. */
const showRoom = (showId: string) => `show:${showId}`;

@WebSocketGateway({
  cors: { origin: true, credentials: true },
})
export class SeatsGateway implements OnGatewayConnection, SeatBroadcaster {
  private readonly logger = new Logger(SeatsGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  handleConnection(client: Socket): void {
    this.logger.debug(`Client connected: ${client.id} (instance ${this.env.INSTANCE_ID})`);
  }

  /**
   * Client subscribes to a show and immediately receives a full snapshot so it
   * can render current availability without a separate HTTP round-trip.
   */
  @SubscribeMessage(SOCKET_EVENTS.JOIN_SHOW)
  async onJoinShow(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinShowPayload,
  ): Promise<void> {
    const { showId } = payload ?? {};
    if (!showId) return;
    await client.join(showRoom(showId));

    const seats = await this.prisma.seat.findMany({
      where: { showId },
      orderBy: { label: 'asc' },
    });
    client.emit(SOCKET_EVENTS.SEATS_SNAPSHOT, {
      showId,
      seats: seats.map(toSeatDto),
    });
  }

  // --- SeatBroadcaster implementation -------------------------------------

  broadcastSeatsUpdated(showId: string, seats: SeatDto[]): void {
    const payload: SeatsUpdatedPayload = { showId, seats };
    // Redis adapter fans this out to clients on ALL instances.
    this.server.to(showRoom(showId)).emit(SOCKET_EVENTS.SEATS_UPDATED, payload);
  }

  broadcastReservationCreated(showId: string, reservationId: string, seatIds: string[]): void {
    this.server
      .to(showRoom(showId))
      .emit(SOCKET_EVENTS.RESERVATION_CREATED, { showId, reservationId, seatIds });
  }
}
