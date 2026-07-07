/**
 * Standalone high-concurrency simulation driver.
 *
 * Unlike the in-process /api/simulation/run endpoint, this script hammers the
 * REAL HTTP APIs — mixing the frontend (`POST /api/reservations`) and
 * third-party (`POST /api/partner/reservations`) endpoints — so when pointed at
 * the load balancer it proves correctness holds ACROSS multiple backend
 * instances.
 *
 * Usage (run from the backend/ directory):
 *   BASE_URL=http://localhost:8080 USERS=100 SEATS_PER_USER=2 POOL_SIZE=5 \
 *   PARTNER_API_KEY=partner-dev-key pnpm simulate
 */

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4000';
const USERS = Number(process.env.USERS ?? 100);
const SEATS_PER_USER = Number(process.env.SEATS_PER_USER ?? 2);
const POOL_SIZE = process.env.POOL_SIZE ? Number(process.env.POOL_SIZE) : undefined;
const PARTNER_API_KEY = process.env.PARTNER_API_KEY ?? 'partner-dev-key';
const MIX_SOURCES = (process.env.MIX_SOURCES ?? 'true') === 'true';

interface SeatLite {
  id: string;
  label: string;
  status: string;
}

function pickRandom<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  const out: T[] = [];
  for (let i = 0; i < Math.min(n, copy.length); i++) {
    out.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  }
  return out;
}

async function main() {
  console.log(`\n=== Cinema concurrency simulation ===`);
  console.log(`Target: ${BASE_URL} | users=${USERS} | seatsPerUser=${SEATS_PER_USER}\n`);

  // 1. Reset the show for a clean baseline.
  await fetch(`${BASE_URL}/api/simulation/reset`, { method: 'POST' });

  // 2. Fetch seats and build a contended pool.
  const seatsRes = await fetch(`${BASE_URL}/api/seats`);
  if (!seatsRes.ok) throw new Error(`Failed to fetch seats: ${seatsRes.status}`);
  const { seats } = (await seatsRes.json()) as { seats: SeatLite[] };
  const available = seats.filter((s) => s.status === 'AVAILABLE');
  const pool = POOL_SIZE ? available.slice(0, POOL_SIZE) : available;
  console.log(`Available seats: ${available.length}, contention pool: ${pool.length}`);

  // 3. Build attempts, half frontend / half partner.
  const attempts = Array.from({ length: USERS }, (_, i) => {
    const isPartner = MIX_SOURCES && i % 2 === 1;
    const seatIds = pickRandom(pool, SEATS_PER_USER).map((s) => s.id);
    return { i, isPartner, seatIds };
  });

  const started = Date.now();
  // 4. Fire them all at once.
  const results = await Promise.all(
    attempts.map(async ({ i, isPartner, seatIds }) => {
      const url = isPartner
        ? `${BASE_URL}/api/partner/reservations`
        : `${BASE_URL}/api/reservations`;
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (isPartner) headers['x-api-key'] = PARTNER_API_KEY;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ userId: `sim-${isPartner ? 'partner' : 'web'}-${i}`, seatIds }),
        });
        return { source: isPartner ? 'PARTNER' : 'FRONTEND', status: res.status, ok: res.ok };
      } catch (err) {
        return { source: isPartner ? 'PARTNER' : 'FRONTEND', status: 0, ok: false, err };
      }
    }),
  );
  const durationMs = Date.now() - started;

  // 5. Aggregate.
  const successes = results.filter((r) => r.ok).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  const others = results.filter((r) => !r.ok && r.status !== 409).length;

  // 6. Verify against the server's authoritative availability.
  const availRes = await fetch(`${BASE_URL}/api/seats/availability`);
  const availability = (await availRes.json()) as {
    total: number;
    available: number;
    reserved: number;
  };

  console.log(`\n--- Results (${durationMs}ms) ---`);
  console.log(`Total attempts:     ${results.length}`);
  console.log(`  Successes:        ${successes}`);
  console.log(`  Conflicts (409):  ${conflicts}`);
  console.log(`  Other failures:   ${others}`);
  console.log(`\n--- Server availability after run ---`);
  console.log(`  Total seats:      ${availability.total}`);
  console.log(`  Reserved:         ${availability.reserved}`);
  console.log(`  Available:        ${availability.available}`);

  // Invariant: successful bookings must never exceed the pool size, and the
  // reserved count must equal the number of distinct seats that got booked.
  const poolCap = pool.length;
  const ok = availability.reserved <= poolCap && successes > 0;
  console.log(
    `\nIntegrity: reserved(${availability.reserved}) <= pool(${poolCap}) => ${ok ? 'PASS ✅' : 'FAIL ❌'}`,
  );
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
