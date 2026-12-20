import { CategoryEditor } from '@/components/admin/categories/category-editor';
import { emptyCategoryForm } from '@/domain/category-form';
import { listAssignableAttributes, listCategoryRows } from '@/server/admin/categories';
import { requireAdmin } from '@/server/admin-guard';
import { categoryLabels } from '../labels';

export default async function NewCategoryPage({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>;
}) {
  await requireAdmin({ area: 'categories' });
  const { parent } = await searchParams;
  const [rows, attributes] = await Promise.all([listCategoryRows(), listAssignableAttributes()]);
  const initial = emptyCategoryForm();
  if (parent && rows.some((r) => r.id === parent)) initial.parentId = parent;
  return (
    <CategoryEditor
      categoryId={null}
      initial={initial}
      imageUrl={null}
      parents={categoryLabels(rows)}
      attributes={attributes}
      relatedOptions={categoryLabels(rows)}
      justCreated={false}
    />
  );
}
