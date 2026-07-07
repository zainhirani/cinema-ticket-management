'use client';

import { SeatStatus, type SeatDto } from '@/contracts';

interface Props {
  seat: SeatDto;
  selected: boolean;
  onToggle: (seatId: string) => void;
}

function classesFor(seat: SeatDto, selected: boolean): string {
  if (selected) return 'bg-emerald-500 border-emerald-300 text-slate-900';
  switch (seat.status) {
    case SeatStatus.RESERVED:
      return 'bg-rose-600 border-rose-400 text-white cursor-not-allowed opacity-80';
    case SeatStatus.HELD:
      return 'bg-amber-500 border-amber-300 text-slate-900 cursor-not-allowed opacity-80';
    default:
      return 'bg-slate-700 border-slate-500 hover:bg-slate-600';
  }
}

export function SeatButton({ seat, selected, onToggle }: Props) {
  const disabled = seat.status !== SeatStatus.AVAILABLE && !selected;
  return (
    <button
      type="button"
      aria-label={`Seat ${seat.label} (${seat.status})`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onToggle(seat.id)}
      className={`h-10 w-10 rounded border text-xs font-semibold transition-colors ${classesFor(
        seat,
        selected,
      )}`}
    >
      {seat.label}
    </button>
  );
}
