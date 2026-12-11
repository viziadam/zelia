import { NextResponse } from 'next/server';
import { buildHealth, type HealthStatus } from '@/lib/health';
import { prisma } from '@/server/db';

export const dynamic = 'force-dynamic';

async function checkDb(): Promise<HealthStatus['db']> {
  if (!process.env.DATABASE_URL) return 'skipped';
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    return 'ok';
  } catch {
    return 'error';
  }
}

export async function GET() {
  const health = buildHealth(new Date(), await checkDb());
  return NextResponse.json(health, {
    status: health.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}
