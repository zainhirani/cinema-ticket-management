import type { SeatDto } from './types';

/**
 * Socket.IO event contract, shared by the gateway (server) and the client.
 * Using string constants avoids typos across the wire.
 */
export const SOCKET_EVENTS = {
  /** Client -> server: subscribe to a show's seat updates. */
  JOIN_SHOW: 'show:join',
  /** Server -> client: full seat snapshot on join. */
  SEATS_SNAPSHOT: 'seats:snapshot',
  /** Server -> client: one or more seats changed status. */
  SEATS_UPDATED: 'seats:updated',
  /** Server -> client: a reservation was created (informational). */
  RESERVATION_CREATED: 'reservation:created',
} as const;

export interface JoinShowPayload {
  showId: string;
}

export interface SeatsSnapshotPayload {
  showId: string;
  seats: SeatDto[];
}

export interface SeatsUpdatedPayload {
  showId: string;
  /** Only the seats whose status changed. */
  seats: SeatDto[];
}

export interface ReservationCreatedPayload {
  showId: string;
  reservationId: string;
  seatIds: string[];
}

/** Typed maps for socket.io generics on both ends. */
export interface ServerToClientEvents {
  [SOCKET_EVENTS.SEATS_SNAPSHOT]: (p: SeatsSnapshotPayload) => void;
  [SOCKET_EVENTS.SEATS_UPDATED]: (p: SeatsUpdatedPayload) => void;
  [SOCKET_EVENTS.RESERVATION_CREATED]: (p: ReservationCreatedPayload) => void;
}

export interface ClientToServerEvents {
  [SOCKET_EVENTS.JOIN_SHOW]: (p: JoinShowPayload) => void;
}
