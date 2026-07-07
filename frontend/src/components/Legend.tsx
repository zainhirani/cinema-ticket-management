const items: { label: string; className: string }[] = [
  { label: 'Available', className: 'bg-slate-700 border-slate-500' },
  { label: 'Selected', className: 'bg-emerald-500 border-emerald-300' },
  { label: 'Held', className: 'bg-amber-500 border-amber-300' },
  { label: 'Reserved', className: 'bg-rose-600 border-rose-400' },
];

export function Legend() {
  return (
    <div className="flex flex-wrap gap-4 text-sm">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-2">
          <span className={`inline-block h-4 w-4 rounded border ${it.className}`} />
          {it.label}
        </div>
      ))}
    </div>
  );
}
