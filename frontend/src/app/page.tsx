'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SeatStatus, type ReservationDto, type SeatDto } from '@/contracts';
import { useSeats } from '@/hooks/useSeats';
import { ApiError, cancelReservation, reserveSeats } from '@/lib/api';
import { getUserId } from '@/lib/user';
import { SeatMap } from '@/components/SeatMap';
import { Legend } from '@/components/Legend';
import { SimulationPanel } from '@/components/SimulationPanel';

interface SeatsState {
  showId: string;
  seats: SeatDto[];
}

export default function Home() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, error } = useSeats();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [lastReservation, setLastReservation] = useState<ReservationDto | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);

  const userId = useMemo(() => getUserId(), []);

  const toggle = (seatId: string) => {
    setConflictMsg(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(seatId)) next.delete(seatId);
      else next.add(seatId);
      return next;
    });
  };

  const reserve = useMutation({
    mutationFn: () => reserveSeats(userId, Array.from(selected)),
    onMutate: async () => {
      setConflictMsg(null);
      // Optimistic: mark the selected seats RESERVED locally right away.
      await queryClient.cancelQueries({ queryKey: ['seats'] });
      const prev = queryClient.getQueryData<SeatsState>(['seats']);
      queryClient.setQueryData<SeatsState>(['seats'], (curr) =>
        curr
          ? {
              ...curr,
              seats: curr.seats.map((s) =>
                selected.has(s.id) ? { ...s, status: SeatStatus.RESERVED } : s,
              ),
            }
          : curr,
      );
      return { prev };
    },
    onError: (err, _vars, ctx) => {
      // Roll back optimistic update; the authoritative state comes from the server.
      if (ctx?.prev) queryClient.setQueryData(['seats'], ctx.prev);
      if (err instanceof ApiError && err.status === 409) {
        const labels = err.body.details?.unavailableSeatLabels ?? [];
        setConflictMsg(
          labels.length
            ? `These seats were just taken: ${labels.join(', ')}. Please pick others.`
            : err.message,
        );
        // Drop the conflicting seats from the selection.
        const lost = new Set(err.body.details?.unavailableSeatIds ?? []);
        setSelected((prev) => new Set(Array.from(prev).filter((id) => !lost.has(id))));
      } else {
        setConflictMsg((err as Error).message);
      }
    },
    onSuccess: (reservation) => {
      setLastReservation(reservation);
      setSelected(new Set());
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['seats'] });
    },
  });

  const cancel = useMutation({
    mutationFn: (reservationId: string) => cancelReservation(reservationId),
    onSuccess: () => {
      setLastReservation(null);
      queryClient.invalidateQueries({ queryKey: ['seats'] });
    },
  });

  const seats = data?.seats ?? [];
  const availableCount = seats.filter((s) => s.status === SeatStatus.AVAILABLE).length;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold">🎬 Cinema Seat Reservation</h1>
        <p className="text-sm text-slate-400">
          You are <span className="font-mono text-slate-200">{userId}</span> · Live updates via
          WebSocket · {availableCount}/{seats.length} seats available
        </p>
      </header>

      {isLoading && <p className="text-slate-400">Loading seats…</p>}
      {isError && (
        <p className="text-rose-400">Failed to load seats: {(error as Error).message}</p>
      )}

      {!isLoading && !isError && (
        <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
          <section className="rounded-lg border border-slate-700 bg-slate-900 p-4">
            <SeatMap seats={seats} selected={selected} onToggle={toggle} />
            <div className="mt-6">
              <Legend />
            </div>
          </section>

          <aside className="space-y-4">
            <div className="rounded-lg border border-slate-700 bg-slate-900 p-4">
              <h2 className="mb-2 text-lg font-semibold">Your selection</h2>
              <p className="mb-3 text-sm text-slate-300">
                {selected.size === 0
                  ? 'No seats selected.'
                  : `${selected.size} seat(s): ${seats
                      .filter((s) => selected.has(s.id))
                      .map((s) => s.label)
                      .join(', ')}`}
              </p>
              <button
                type="button"
                disabled={selected.size === 0 || reserve.isPending}
                onClick={() => reserve.mutate()}
                className="w-full rounded bg-emerald-600 px-4 py-2 font-semibold hover:bg-emerald-500 disabled:opacity-50"
              >
                {reserve.isPending ? 'Reserving…' : 'Reserve selected'}
              </button>
              {conflictMsg && <p className="mt-3 text-sm text-rose-400">{conflictMsg}</p>}
            </div>

            {lastReservation && (
              <div className="rounded-lg border border-emerald-800 bg-emerald-950 p-4 text-sm">
                <h3 className="mb-1 font-semibold text-emerald-200">Reservation confirmed</h3>
                <p className="font-mono text-xs text-emerald-300/80">
                  {lastReservation.reservationId}
                </p>
                <p className="mt-1">Seats: {lastReservation.seatLabels.join(', ')}</p>
                <p className="text-slate-400">
                  {new Date(lastReservation.timestamp).toLocaleTimeString()}
                </p>
                <button
                  type="button"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate(lastReservation.reservationId)}
                  className="mt-2 rounded bg-slate-700 px-3 py-1 text-xs hover:bg-slate-600 disabled:opacity-50"
                >
                  {cancel.isPending ? 'Cancelling…' : 'Cancel reservation'}
                </button>
              </div>
            )}

            <SimulationPanel />
          </aside>
        </div>
      )}
    </main>
  );
}
