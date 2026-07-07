'use client';

import { useMemo } from 'react';
import type { SeatDto } from '@/contracts';
import { SeatButton } from './SeatButton';

interface Props {
  seats: SeatDto[];
  selected: Set<string>;
  onToggle: (seatId: string) => void;
}

export function SeatMap({ seats, selected, onToggle }: Props) {
  // Group seats by row letter for a screen-like layout.
  const rows = useMemo(() => {
    const map = new Map<string, SeatDto[]>();
    for (const seat of seats) {
      const row = seat.label[0];
      if (!map.has(row)) map.set(row, []);
      map.get(row)!.push(seat);
    }
    return Array.from(map.entries());
  }, [seats]);

  return (
    <div className="space-y-3">
      <div className="mx-auto mb-6 w-3/4 rounded bg-slate-800 py-1 text-center text-xs uppercase tracking-widest text-slate-400">
        Screen
      </div>
      {rows.map(([row, rowSeats]) => (
        <div key={row} className="flex items-center justify-center gap-2">
          <span className="w-5 text-right text-xs text-slate-500">{row}</span>
          <div className="flex gap-2">
            {rowSeats.map((seat) => (
              <SeatButton
                key={seat.id}
                seat={seat}
                selected={selected.has(seat.id)}
                onToggle={onToggle}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
