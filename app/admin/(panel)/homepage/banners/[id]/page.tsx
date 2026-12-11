import { notFound } from 'next/navigation';
import { BannerEditor } from '@/components/admin/homepage/banner-editor';
import { getBanner } from '@/server/admin/homepage';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function BannerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin({ area: 'marketing' });
  const { id } = await params;
  const banner = await getBanner(id);
  if (!banner || !banner.blockId) notFound();
  return (
    <BannerEditor
      blockId={banner.blockId}
      bannerId={id}
      initial={banner.form}
      imageUrl={banner.imageUrl}
      categories={await categoryOptions()}
    />
  );
}
