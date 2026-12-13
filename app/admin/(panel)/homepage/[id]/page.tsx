import { notFound } from 'next/navigation';
import { BlockEditor } from '@/components/admin/homepage/block-editor';
import { getBlock, listBanners } from '@/server/admin/homepage';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function BlockPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  await requireAdmin({ area: 'marketing' });
  const { id } = await params;
  const { saved } = await searchParams;
  const block = await getBlock(id);
  if (!block) notFound();
  const banners = block.type === 'hero' ? await listBanners(id) : [];
  return (
    <BlockEditor
      blockId={id}
      type={block.type}
      initial={block.form}
      categories={await categoryOptions()}
      banners={banners.map((b) => ({
        id: b.id,
        title: b.title,
        imageUrl: b.imageUrl,
        status: b.status,
      }))}
      saved={saved === '1'}
    />
  );
}
