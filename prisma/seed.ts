import 'dotenv/config';
import { createPrismaClient } from '../src/server/db';
import { runSeed } from './seed/index';

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.SEED_FORCE !== '1') {
    throw new Error(
      'Refusing to seed (it wipes all data) in production. Set SEED_FORCE=1 to override.',
    );
  }
  const prisma = createPrismaClient();
  try {
    await runSeed(prisma);
    const [products, categories, orders] = await Promise.all([
      prisma.product.count(),
      prisma.category.count(),
      prisma.order.count(),
    ]);
    console.log(`Seed done: ${categories} categories, ${products} products, ${orders} orders.`);
    console.log(
      `Admin: ${process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com'} (password from SEED_ADMIN_PASSWORD, default in prisma/seed/index.ts; change it!)`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
