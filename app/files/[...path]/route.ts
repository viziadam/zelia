import { NextResponse } from 'next/server';
import { mimeFor, readUpload, resolveUpload } from '@/server/files';

export const dynamic = 'force-dynamic';

// Public product photos. File names are random, so they can be cached for a long time.
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const file = resolveUpload(path);
  const type = file ? mimeFor(file) : null;
  if (!file || !type) return new NextResponse(null, { status: 404 });
  try {
    const bytes = await readUpload(file);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
