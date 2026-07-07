import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Fixed id so the frontend and simulation can reference a well-known show. */
export const DEFAULT_SHOW_ID = '11111111-1111-1111-1111-111111111111';

const ROWS = ['A', 'B', 'C', 'D', 'E'];
const COLS = 10; // 5 rows x 10 cols = 50 seats

async function main() {
  const show = await prisma.show.upsert({
    where: { id: DEFAULT_SHOW_ID },
    update: {},
    create: {
      id: DEFAULT_SHOW_ID,
      title: 'The Concurrency Chronicles',
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });

  const labels: string[] = [];
  for (const row of ROWS) {
    for (let c = 1; c <= COLS; c++) {
      labels.push(`${row}${c}`);
    }
  }

  // Idempotent: only create seats that don't already exist.
  const existing = await prisma.seat.findMany({
    where: { showId: show.id },
    select: { label: true },
  });
  const existingLabels = new Set(existing.map((s) => s.label));
  const toCreate = labels
    .filter((label) => !existingLabels.has(label))
    .map((label) => ({ showId: show.id, label }));

  if (toCreate.length > 0) {
    await prisma.seat.createMany({ data: toCreate });
  }

  const count = await prisma.seat.count({ where: { showId: show.id } });
  console.log(`Seeded show "${show.title}" (${show.id}) with ${count} seats.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
