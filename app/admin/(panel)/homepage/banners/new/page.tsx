import { notFound } from 'next/navigation';
import { BannerEditor } from '@/components/admin/homepage/banner-editor';
import { emptyBannerForm } from '@/domain/banner-form';
import { getBlock } from '@/server/admin/homepage';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function NewBannerPage({
  searchParams,
}: {
  searchParams: Promise<{ block?: string }>;
}) {
  await requireAdmin({ area: 'marketing' });
  const { block } = await searchParams;
  const b = block ? await getBlock(block) : null;
  if (!block || !b || b.type !== 'hero') notFound();
  return (
    <BannerEditor
      blockId={block}
      bannerId={null}
      initial={emptyBannerForm()}
      imageUrl={null}
      categories={await categoryOptions()}
    />
  );
}
