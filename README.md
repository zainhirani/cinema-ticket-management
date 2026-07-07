# 🎬 Real-Time Cinema Seat Reservation System

A real-time cinema seat-reservation system built to stay **correct under high
concurrency** and **horizontally scalable** across multiple backend instances.

The hard guarantee: **a seat can never be reserved by more than one user** — even
when 100 requests hit the same seats simultaneously, and even when those requests
arrive from *both* the frontend API and a third-party partner API, on *different*
server instances behind a load balancer.

- **Two standalone projects:** `backend/` (NestJS) and `frontend/` (Next.js), each
  independently installable, testable, and deployable.
- **Backend:** NestJS (Express) · Prisma · PostgreSQL · Redis
- **Frontend:** Next.js 15 (App Router) · React Query · Tailwind
- **Real-time:** Socket.IO + Redis adapter (fan-out across all instances)

---

## Table of Contents

1. [Project structure](#project-structure)
2. [How correctness is guaranteed](#how-correctness-is-guaranteed)
3. [How the third-party API shares booking logic](#how-the-third-party-api-shares-booking-logic)
4. [Real-time across multiple instances](#real-time-across-multiple-instances)
5. [Quick start (Docker — multi-instance)](#quick-start-docker--multi-instance)
6. [Local development](#local-development)
7. [Running the concurrency simulation](#running-the-concurrency-simulation)
8. [API reference](#api-reference)
9. [Testing](#testing)
10. [Bonus features](#bonus-features)
11. [Assumptions](#assumptions)
12. [Trade-offs](#trade-offs)

---

## Project structure

Two self-contained projects at the root — no monorepo tooling, no shared root
`node_modules`. Each project installs and runs on its own.

```
cinema-ticket-management/
├── backend/          # NestJS API (REST + WebSocket), Prisma, tests, simulate script
│   ├── src/
│   │   ├── contracts/    # API/socket contract: types, Zod schemas, event names (SOURCE OF TRUTH)
│   │   ├── booking/      # BookingService — the single shared booking domain
│   │   ├── seats/ reservations/ partner/ simulation/  # feature modules
│   │   ├── realtime/     # Socket.IO gateway + Redis adapter
│   │   ├── expiration/   # scheduled hold-release sweep
│   │   └── common/ config/ prisma/ redis/             # infrastructure
│   ├── prisma/       # schema, migrations (incl. the partial unique index), seed
│   ├── scripts/      # simulate.ts (HTTP concurrency driver)
│   └── test/         # concurrency integration test
├── frontend/         # Next.js app
│   └── src/
│       ├── contracts/   # MIRROR of backend/src/contracts — keep in sync
│       ├── app/ components/ hooks/ lib/
├── docker/           # nginx load-balancer config
├── docker-compose.yml
└── README.md
```

### The `contracts/` module (shared API contract)

The frontend and backend must agree on an exact contract: the reservation
request/response shapes, the Socket.IO event names + payloads, and the Zod
validation rules. Both projects keep this in a `src/contracts/` module.

- `backend/src/contracts/` is the **source of truth**.
- `frontend/src/contracts/` mirrors it so the browser bundle imports the same
  types and validation without reaching into the backend project.

> **Trade-off:** because the two apps are fully independent (no shared workspace
> package), the contract lives in both. It is a small, stable set of files
> (enums, types, Zod schemas, event names). If you later want a single source with
> zero duplication, promote `contracts/` to a published package or a workspace —
> see [Trade-offs](#trade-offs).

---

## How correctness is guaranteed

PostgreSQL is the **single serialization point**, so correctness is independent of
how many API instances are running. There are **two layers of defense**, both in
[`backend/src/booking/booking.service.ts`](backend/src/booking/booking.service.ts)
and the [init migration](backend/prisma/migrations/20260101000000_init/migration.sql).

### Layer 1 — Pessimistic row locks inside a transaction

Each reservation runs in one transaction:

1. `SELECT ... FROM seats WHERE id = ANY($seatIds) ORDER BY id FOR UPDATE`
   locks the exact seat rows **in a deterministic (id-sorted) order**, so
   competing transactions queue instead of racing — and never deadlock.
2. Availability is checked **after** the lock is held. A competitor that was
   blocked re-reads the committed state and correctly sees the seat as taken.
3. The reservation + join rows are created and seats flipped to `RESERVED`
   (or `HELD` for a hold), then the transaction commits.

Because a competing transaction for an overlapping seat blocks on step 1 until the
first commits, double-booking is impossible. This is the classic pessimistic-lock
pattern and is the most robust approach under heavy contention (no optimistic-retry
storms).

### Layer 2 — A hard database invariant (backstop)

A **partial unique index** guarantees the storage layer itself cannot hold the same
seat in two active reservations, regardless of application logic:

```sql
CREATE UNIQUE INDEX one_active_reservation_per_seat
  ON reservation_seats (seat_id)
  WHERE active = true;
```

When a reservation is cancelled/expired, its join rows are set `active = false`,
freeing the seat. Any violation surfaces as a `P2002` unique error, which the
[global exception filter](backend/src/common/filters/all-exceptions.filter.ts)
maps to `409 Conflict`.

### Why this holds across multiple instances

Every instance connects to the **same PostgreSQL**. Row locks and the unique index
are enforced by the database, not by any single process — so N API instances behind
a load balancer are as safe as one. This is verified by the concurrency simulation
run through the load balancer against **two** API instances (see below).

---

## How the third-party API shares booking logic

There is exactly **one** implementation of the booking rules:
`BookingService.reserveSeats(command)`.

- The frontend path ([`reservations.controller.ts`](backend/src/reservations/reservations.controller.ts))
  calls it with `source: FRONTEND`.
- The third-party path ([`partner.controller.ts`](backend/src/partner/partner.controller.ts))
  authenticates with an `x-api-key` header, then calls the **same** method with
  `source: PARTNER`.
- The simulation calls the **same** method too.

Because all paths funnel through the same transaction + locks + unique index, a
frontend request and a partner request that race for the same seat are serialized by
PostgreSQL — one wins with `201`, the other gets `409`. No separate logic, no way to
bypass the guarantee.

---

## Real-time across multiple instances

The frontend keeps seat availability live via Socket.IO. On any reservation, cancel,
or expiry, the responsible instance emits `seats:updated`. The
[`@socket.io/redis-adapter`](backend/src/realtime/redis-io.adapter.ts) publishes
that event through Redis pub/sub so it reaches clients connected to **every**
instance — not just the one that processed the change. No sticky sessions are needed
for the WebSocket transport.

*(Verified: 6 clients round-robined across both instances all received an update
produced by a reservation that only one instance handled.)*

---

## Quick start (Docker — multi-instance)

This brings up the full topology: **nginx load balancer → api-1 + api-2 → Postgres +
Redis**, plus the web app. Migrations + seed run automatically via a one-shot
`migrate` service.

```bash
# Requires Docker Desktop.
docker compose up -d --build

# Web UI:            http://localhost:3000
# API (via nginx):   http://localhost:8080/api/health
```

> **Behind an SSL-inspecting corporate proxy?** If the image build fails with
> `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, the container can't verify the registry's TLS
> cert. Build with the documented opt-in workaround (off by default):
> ```bash
> INSECURE_TLS=true docker compose up -d --build
> ```

Run the concurrency simulation against the load balancer (spreads across both
instances):

```bash
cd backend
BASE_URL=http://localhost:8080 USERS=100 SEATS_PER_USER=1 POOL_SIZE=5 \
  PARTNER_API_KEY=partner-dev-key pnpm simulate
```

Tear down:

```bash
docker compose down          # keep data
docker compose down -v       # also drop the Postgres volume
```

---

## Local development

Prereqs: Node ≥ 20, pnpm (`corepack enable`), and a Postgres + Redis (the compose
file can provide just those). The two projects are installed and run separately.

```bash
# Start Postgres + Redis only (host port 5433 avoids clashing with a local PG)
docker compose up -d postgres redis

# --- Backend ---
cd backend
cp .env.example .env                 # DATABASE_URL points at localhost:5433
pnpm install
pnpm prisma:generate
pnpm prisma:migrate
pnpm prisma:seed
pnpm dev                             # http://localhost:4000

# --- Frontend (new terminal) ---
cd frontend
cp .env.example .env.local
pnpm install
pnpm dev                             # http://localhost:3000
```

---

## Running the concurrency simulation

The **core requirement**. Three ways to trigger it, all sharing the same booking
logic:

### 1. UI button
Open the web app → **Concurrency Simulation** panel → *Run simulation*. Renders the
report including the double-booking integrity check.

### 2. In-process API endpoint
```bash
curl -X POST http://localhost:8080/api/simulation/run \
  -H 'content-type: application/json' \
  -d '{"users":100,"seatsPerUser":2,"seatPoolSize":5,"mixSources":true,"reset":true}'
```
Fires N concurrent reservations at a small seat pool through `BookingService`
(mixed `FRONTEND`/`PARTNER` sources), then runs a SQL integrity check
(`GROUP BY seat_id HAVING count(*) > 1` must be empty).

### 3. Standalone HTTP script (best cross-instance proof)
Drives real HTTP load — mixing `POST /api/reservations` and
`POST /api/partner/reservations` — through the load balancer:
```bash
cd backend
BASE_URL=http://localhost:8080 USERS=100 SEATS_PER_USER=1 POOL_SIZE=5 \
  PARTNER_API_KEY=partner-dev-key pnpm simulate
```

**Expected result:** with a 5-seat pool and 100 single-seat requests → exactly **5
successes**, **95 conflicts (409)**, **0 double-booked seats**.

---

## API reference

Base path `/api`. Errors use a consistent envelope:
`{ statusCode, error, message, details? }`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/seats` | – | All seats with status |
| `GET` | `/api/seats/availability` | – | Availability summary |
| `POST` | `/api/reservations` | – | Reserve seats `{ userId, seatIds[] }` |
| `GET` | `/api/reservations/:id` | – | Get a reservation |
| `DELETE` | `/api/reservations/:id` | – | Cancel + release seats |
| `POST` | `/api/partner/reservations` | `x-api-key` | Third-party reserve (same logic) |
| `POST` | `/api/simulation/run` | – | Run concurrency simulation |
| `POST` | `/api/simulation/reset` | – | Release all seats (demo/test helper) |
| `GET` | `/api/health` | – | Liveness + which instance answered |

A reservation response includes the required fields: `reservationId`, `userId`,
`seatIds`, `seatLabels`, `timestamp`, plus `status`, `source`, and `expiresAt`.

Add `?holdSeconds=300` to a reserve call to create an auto-expiring **hold** instead
of a permanent reservation.

---

## Testing

```bash
cd backend

# Unit tests (no DB needed) — BookingService branch logic
pnpm test:unit

# Integration/concurrency tests (needs Postgres from docker compose)
pnpm test:integration
```

The integration test
([`booking.concurrency.int-spec.ts`](backend/test/booking.concurrency.int-spec.ts))
fires **100 concurrent reservations** at a tiny contended pool from mixed
FRONTEND/PARTNER sources and asserts:
- zero double-booked seats,
- reservations are all-or-nothing,
- successful bookings never exceed pool capacity.

---

## Bonus features

- ✅ **Reservation expiration** — `holdSeconds` creates a `HELD` reservation; a
  Redis-locked scheduled sweep ([`expiration.service.ts`](backend/src/expiration/expiration.service.ts))
  releases expired holds and broadcasts the change.
- ✅ **Reservation cancellation** — `DELETE /api/reservations/:id`.
- ✅ **Concurrency tests** — unit + integration (see above).
- ✅ **Authentication** — per-browser user identity + API-key guard for partners.
- ✅ **Optimistic UI** — selected seats flip immediately on reserve and roll back on
  conflict, reconciled by the real-time event.
- ✅ **Docker setup** — full multi-instance stack with load balancer.

---

## Assumptions

- A single movie show with 50 seats (rows A–E × 1–10), created by the seed with a
  well-known id so the frontend needs no configuration.
- User identity is a lightweight client-generated id (no full auth/login), which is
  sufficient to attribute reservations. Partner auth is a shared API key.
- Reservations are permanent by default; expiration is opt-in per request.
- Dev credentials (Postgres user/pass, partner API key) are committed for
  convenience — **replace them in any real deployment.**

## Trade-offs

- **Two independent projects vs. a monorepo.** The projects are fully decoupled
  (separate installs, deploys, and `node_modules`), which is simple and readable.
  The cost is that the API contract lives in both `backend/src/contracts` and
  `frontend/src/contracts`. It is small and stable; if zero-duplication becomes
  important, promote it to a published package or a pnpm workspace.
- **Pessimistic locks vs. optimistic versioning vs. Redis locks.** We use DB row
  locks because PostgreSQL is already the source of truth. Optimistic versioning
  would cause retry storms under the heavy contention this system is designed for; a
  Redis distributed lock would add a second consensus system that can drift from the
  DB. Redis is used only for pub/sub and the sweep lock — never as the correctness
  authority.
- **`FOR UPDATE` under extreme contention** serializes conflicting bookings, trading
  a little throughput on hot seats for absolute correctness — the right call for this
  problem. Non-overlapping bookings still run concurrently.
- **nginx round-robin (no sticky sessions).** Chosen so load genuinely spreads across
  instances; the Redis adapter makes stickiness unnecessary for the WebSocket
  transport. Polling-fallback-heavy deployments could add `ip_hash`.
- **Socket.IO** over raw WS/SSE for its mature reconnection handling and first-class
  Redis adapter.
