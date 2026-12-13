import { NextResponse } from 'next/server';
import { setCategoryImage } from '@/server/admin/categories';
import { getAdminOrNull } from '@/server/admin-guard';
import { MAX_IMAGE_BYTES } from '@/server/files';

export const dynamic = 'force-dynamic';

const STATUS = { not_found: 404, not_image: 415, too_large: 413 } as const;

// Route handler instead of a server action: the upload must not be limited by the action body size.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('categories');
  if (!admin) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await params;
  if (Number(req.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES + 64 * 1024) {
    return NextResponse.json({ error: 'too_large' }, { status: 413 });
  }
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
  const result = await setCategoryImage(admin.id, id, new Uint8Array(await file.arrayBuffer()));
  if (!result.ok) return NextResponse.json({ error: result.code }, { status: STATUS[result.code] });
  return NextResponse.json({ ok: true });
}
