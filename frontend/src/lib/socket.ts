import { io, type Socket } from 'socket.io-client';
import {
  SOCKET_EVENTS,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@/contracts';
import { API_URL } from './config';

export type CinemaSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: CinemaSocket | null = null;

/** Lazily create a single shared socket connection. */
export function getSocket(): CinemaSocket {
  if (!socket) {
    socket = io(API_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  }
  return socket;
}

export function joinShow(showId: string): void {
  getSocket().emit(SOCKET_EVENTS.JOIN_SHOW, { showId });
}
