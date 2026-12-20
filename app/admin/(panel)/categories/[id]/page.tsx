import { notFound } from 'next/navigation';
import { CategoryEditor } from '@/components/admin/categories/category-editor';
import {
  getCategoryForEdit,
  listAssignableAttributes,
  listCategoryRows,
} from '@/server/admin/categories';
import { requireAdmin } from '@/server/admin-guard';
import { categoryLabels } from '../labels';

export default async function EditCategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await requireAdmin({ area: 'categories' });
  const { id } = await params;
  const { created } = await searchParams;
  const [edit, rows, attributes] = await Promise.all([
    getCategoryForEdit(id),
    listCategoryRows(),
    listAssignableAttributes(),
  ]);
  if (!edit) notFound();
  return (
    <CategoryEditor
      categoryId={edit.id}
      initial={edit.form}
      imageUrl={edit.imageUrl}
      parents={categoryLabels(rows).filter((p) => p.id !== edit.id)}
      attributes={attributes}
      relatedOptions={categoryLabels(rows).filter((p) => p.id !== edit.id)}
      justCreated={created === '1'}
    />
  );
}
