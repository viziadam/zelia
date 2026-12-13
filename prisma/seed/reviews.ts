import type { PrismaClient } from '../../src/generated/prisma/client';

const DAY = 86_400_000;

// Demo reviews (invented text and names) so the stars, the review list and the shop reply can be seen.
const DEMO: {
  rating: number;
  title: string | null;
  body: string;
  author: string;
  reply?: string;
}[] = [
  {
    rating: 5,
    title: 'Exact ce căutam',
    body: 'Geanta este spațioasă și arată foarte bine. Materialul pare rezistent, iar fermoarele merg lin.',
    author: 'Andreea Marin',
  },
  {
    rating: 4,
    title: 'Calitate bună pentru preț',
    body: 'Livrarea a fost rapidă. Culoarea e puțin mai închisă decât în poze, dar sunt mulțumită.',
    author: 'Ioana Pop',
    reply: 'Îți mulțumim pentru părere! Ne bucurăm că ai primit rapid comanda.',
  },
  {
    rating: 5,
    title: null,
    body: 'O folosesc zilnic de o lună și arată ca nouă. O recomand cu încredere.',
    author: 'Mihai Radu',
  },
  {
    rating: 3,
    title: 'Ok, dar mai mică decât mă așteptam',
    body: 'E frumoasă, însă încape mai puțin decât credeam. Verificați dimensiunile înainte să comandați.',
    author: 'Elena Dumitru',
  },
];

export async function seedReviews(prisma: PrismaClient, now: Date): Promise<void> {
  // one product per variant group: the variants of a model share their reviews
  const candidates = await prisma.product.findMany({
    where: { status: 'ACTIVE', NOT: { sku: { startsWith: 'PPB088' } } },
    orderBy: { sku: 'asc' },
    select: { id: true, variantGroupId: true },
  });
  const seen = new Set<string>();
  const products = candidates
    .filter((p) => {
      const key = p.variantGroupId ?? p.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
  let n = 0;
  for (const [i, p] of products.entries()) {
    for (const [j, r] of DEMO.slice(0, 4 - i).entries()) {
      await prisma.review.create({
        data: {
          productId: p.id,
          rating: r.rating,
          title: r.title,
          body: r.body,
          authorName: r.author,
          locale: 'ro',
          status: 'APPROVED',
          reply: r.reply ?? null,
          createdAt: new Date(now.getTime() - (n + j * 3 + 2) * DAY),
        },
      });
    }
    n++;
  }
}
