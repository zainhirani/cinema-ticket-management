-- Enable pgcrypto is not required since Prisma supplies UUIDs from the app.

-- CreateEnum
CREATE TYPE "SeatStatus" AS ENUM ('AVAILABLE', 'HELD', 'RESERVED');
CREATE TYPE "ReservationStatus" AS ENUM ('CONFIRMED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "BookingSource" AS ENUM ('FRONTEND', 'PARTNER', 'SIMULATION');

-- CreateTable: shows
CREATE TABLE "shows" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "shows_pkey" PRIMARY KEY ("id")
);

-- CreateTable: seats
CREATE TABLE "seats" (
    "id" UUID NOT NULL,
    "show_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "status" "SeatStatus" NOT NULL DEFAULT 'AVAILABLE',
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable: reservations
CREATE TABLE "reservations" (
    "id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "show_id" UUID NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'CONFIRMED',
    "source" "BookingSource" NOT NULL DEFAULT 'FRONTEND',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3),
    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable: reservation_seats
CREATE TABLE "reservation_seats" (
    "id" UUID NOT NULL,
    "reservation_id" UUID NOT NULL,
    "seat_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "reservation_seats_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "seats_show_id_label_key" ON "seats"("show_id", "label");
CREATE INDEX "seats_show_id_status_idx" ON "seats"("show_id", "status");
CREATE INDEX "reservations_status_expires_at_idx" ON "reservations"("status", "expires_at");
CREATE INDEX "reservations_user_id_idx" ON "reservations"("user_id");
CREATE INDEX "reservation_seats_reservation_id_idx" ON "reservation_seats"("reservation_id");
CREATE INDEX "reservation_seats_seat_id_idx" ON "reservation_seats"("seat_id");

-- ============================================================================
-- THE CRITICAL INVARIANT
-- A seat can appear in AT MOST ONE active reservation. This is a hard database
-- guarantee that holds regardless of application code or how many API instances
-- run: any attempt to double-book a seat fails at the storage layer.
-- ============================================================================
CREATE UNIQUE INDEX "one_active_reservation_per_seat"
    ON "reservation_seats"("seat_id")
    WHERE "active" = true;

-- Foreign keys
ALTER TABLE "seats" ADD CONSTRAINT "seats_show_id_fkey"
    FOREIGN KEY ("show_id") REFERENCES "shows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_show_id_fkey"
    FOREIGN KEY ("show_id") REFERENCES "shows"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reservation_seats" ADD CONSTRAINT "reservation_seats_reservation_id_fkey"
    FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reservation_seats" ADD CONSTRAINT "reservation_seats_seat_id_fkey"
    FOREIGN KEY ("seat_id") REFERENCES "seats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
