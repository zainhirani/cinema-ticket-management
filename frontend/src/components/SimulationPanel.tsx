'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { SimulationReport } from '@/contracts';
import { runSimulation } from '@/lib/api';

/**
 * Fires the in-process concurrency simulation (100 users by default) against
 * the shared booking logic and renders the report — including the crucial
 * "double-booked seats" integrity check.
 */
export function SimulationPanel() {
  const [users, setUsers] = useState(100);
  const [poolSize, setPoolSize] = useState(5);
  const [seatsPerUser, setSeatsPerUser] = useState(1);

  const mutation = useMutation<SimulationReport>({
    mutationFn: () =>
      runSimulation({
        users,
        seatPoolSize: poolSize,
        seatsPerUser,
        mixSources: true,
        reset: true,
      }),
  });

  const report = mutation.data;

  return (
    <div className="rounded-lg border border-slate-700 bg-slate-900 p-4">
      <h2 className="mb-1 text-lg font-semibold">Concurrency Simulation</h2>
      <p className="mb-3 text-sm text-slate-400">
        Fires N concurrent reservations (mixed frontend + third-party) at a small seat pool, then
        verifies no seat was booked twice.
      </p>

      <div className="mb-3 flex flex-wrap gap-3 text-sm">
        <label className="flex flex-col">
          Users
          <input
            type="number"
            value={users}
            min={1}
            max={1000}
            onChange={(e) => setUsers(Number(e.target.value))}
            className="w-24 rounded bg-slate-800 px-2 py-1"
          />
        </label>
        <label className="flex flex-col">
          Seat pool
          <input
            type="number"
            value={poolSize}
            min={1}
            max={50}
            onChange={(e) => setPoolSize(Number(e.target.value))}
            className="w-24 rounded bg-slate-800 px-2 py-1"
          />
        </label>
        <label className="flex flex-col">
          Seats / user
          <input
            type="number"
            value={seatsPerUser}
            min={1}
            max={10}
            onChange={(e) => setSeatsPerUser(Number(e.target.value))}
            className="w-24 rounded bg-slate-800 px-2 py-1"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
        className="rounded bg-indigo-600 px-4 py-2 font-semibold hover:bg-indigo-500 disabled:opacity-50"
      >
        {mutation.isPending ? 'Running…' : 'Run simulation'}
      </button>

      {mutation.isError && (
        <p className="mt-3 text-sm text-rose-400">
          {(mutation.error as Error).message}
        </p>
      )}

      {report && (
        <div className="mt-4 space-y-2 text-sm">
          <div
            className={`rounded px-3 py-2 font-semibold ${
              report.integrityOk ? 'bg-emerald-900 text-emerald-200' : 'bg-rose-900 text-rose-200'
            }`}
          >
            {report.integrityOk
              ? `✅ Integrity OK — 0 double-booked seats`
              : `❌ INTEGRITY FAILURE — ${report.doubleBookedSeatIds.length} double-booked`}
          </div>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1">
            <li>Total attempts: {report.totalAttempts}</li>
            <li>Duration: {report.durationMs} ms</li>
            <li>Successes: {report.successes}</li>
            <li>Conflicts (409): {report.conflicts}</li>
            <li>Distinct seats booked: {report.distinctSeatsBooked}</li>
            <li>Other failures: {report.otherFailures}</li>
            <li>Frontend ok: {report.bySource.FRONTEND.successes}/{report.bySource.FRONTEND.attempts}</li>
            <li>Partner ok: {report.bySource.PARTNER.successes}/{report.bySource.PARTNER.attempts}</li>
          </ul>
        </div>
      )}
    </div>
  );
}
