import { notFound } from 'next/navigation';
import { AttributeEditor } from '@/components/admin/attributes/attribute-editor';
import { getAttributeForEdit } from '@/server/admin/attributes';
import { requireAdmin } from '@/server/admin-guard';

export default async function EditAttributePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await requireAdmin({ area: 'attributes' });
  const { id } = await params;
  const { created } = await searchParams;
  const edit = await getAttributeForEdit(id);
  if (!edit) notFound();
  return (
    <AttributeEditor
      attributeId={edit.id}
      initial={edit.form}
      typeLocked={Boolean(edit.productField) || edit.productCount > 0}
      productCount={edit.productCount}
      justCreated={created === '1'}
    />
  );
}
