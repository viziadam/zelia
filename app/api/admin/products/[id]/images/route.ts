import { NextResponse } from 'next/server';
import { addProductImage } from '@/server/admin/products';
import { getAdminOrNull } from '@/server/admin-guard';
import { MAX_IMAGE_BYTES } from '@/server/files';

export const dynamic = 'force-dynamic';

const STATUS = { not_found: 404, not_image: 415, too_large: 413 } as const;

// Image upload is a route handler (not a server action): server actions cap the request body at 1 MB.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('products');
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > MAX_IMAGE_BYTES + 64 * 1024)
    return NextResponse.json({ error: 'too_large' }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'not_image' }, { status: 400 });
  }
  const file = form.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'not_image' }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES)
    return NextResponse.json({ error: 'too_large' }, { status: 413 });
  const alt = typeof form.get('alt') === 'string' ? (form.get('alt') as string) : '';
  const result = await addProductImage(admin.id, id, new Uint8Array(await file.arrayBuffer()), alt);
  if (!result.ok) return NextResponse.json({ error: result.code }, { status: STATUS[result.code] });
  return NextResponse.json({ ok: true });
}
