import { AttributeEditor } from '@/components/admin/attributes/attribute-editor';
import { emptyAttributeForm } from '@/domain/attribute-form';
import { requireAdmin } from '@/server/admin-guard';

export default async function NewAttributePage() {
  await requireAdmin({ area: 'attributes' });
  return (
    <AttributeEditor
      attributeId={null}
      initial={emptyAttributeForm()}
      typeLocked={false}
      productCount={0}
      justCreated={false}
    />
  );
}
