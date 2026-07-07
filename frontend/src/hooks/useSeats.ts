'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  SOCKET_EVENTS,
  type SeatDto,
  type SeatsSnapshotPayload,
  type SeatsUpdatedPayload,
} from '@/contracts';
import { getSeats } from '@/lib/api';
import { getSocket, joinShow } from '@/lib/socket';

interface SeatsState {
  showId: string;
  seats: SeatDto[];
}

const SEATS_KEY = ['seats'];

/**
 * Loads seats via HTTP for the initial render, then keeps them live by
 * merging real-time Socket.IO events into the React Query cache. Because the
 * server broadcasts through the Redis adapter, updates arrive no matter which
 * backend instance processed the reservation.
 */
export function useSeats() {
  const queryClient = useQueryClient();

  const query = useQuery<SeatsState>({
    queryKey: SEATS_KEY,
    queryFn: getSeats,
  });

  const showId = query.data?.showId;

  useEffect(() => {
    const socket = getSocket();

    const applyUpdate = (changed: SeatDto[]) => {
      queryClient.setQueryData<SeatsState>(SEATS_KEY, (prev) => {
        if (!prev) return prev;
        const map = new Map(prev.seats.map((s) => [s.id, s]));
        for (const seat of changed) map.set(seat.id, seat);
        return { ...prev, seats: Array.from(map.values()).sort(sortByLabel) };
      });
    };

    const onSnapshot = (payload: SeatsSnapshotPayload) => {
      queryClient.setQueryData<SeatsState>(SEATS_KEY, {
        showId: payload.showId,
        seats: [...payload.seats].sort(sortByLabel),
      });
    };
    const onUpdated = (payload: SeatsUpdatedPayload) => applyUpdate(payload.seats);

    socket.on(SOCKET_EVENTS.SEATS_SNAPSHOT, onSnapshot);
    socket.on(SOCKET_EVENTS.SEATS_UPDATED, onUpdated);

    // (Re)join the room whenever we (re)connect so we get fresh snapshots.
    const onConnect = () => {
      if (showId) joinShow(showId);
    };
    socket.on('connect', onConnect);
    if (socket.connected && showId) joinShow(showId);

    return () => {
      socket.off(SOCKET_EVENTS.SEATS_SNAPSHOT, onSnapshot);
      socket.off(SOCKET_EVENTS.SEATS_UPDATED, onUpdated);
      socket.off('connect', onConnect);
    };
  }, [queryClient, showId]);

  return query;
}

function sortByLabel(a: SeatDto, b: SeatDto): number {
  // "A2" before "A10": compare row then numeric column.
  const ra = a.label[0];
  const rb = b.label[0];
  if (ra !== rb) return ra < rb ? -1 : 1;
  return Number(a.label.slice(1)) - Number(b.label.slice(1));
}
