import type { CategoryRow } from '@/server/admin/categories';

/** "Genți › Genți de umăr" labels in tree order, for parent selects. */
export function categoryLabels(rows: CategoryRow[]): { id: string; label: string }[] {
  const children = new Map<string | null, CategoryRow[]>();
  for (const r of rows) children.set(r.parentId, [...(children.get(r.parentId) ?? []), r]);
  const out: { id: string; label: string }[] = [];
  const walk = (parent: string | null, prefix: string) => {
    for (const r of (children.get(parent) ?? []).sort((a, b) => a.position - b.position)) {
      const label = prefix ? `${prefix} › ${r.name}` : r.name;
      out.push({ id: r.id, label });
      walk(r.id, label);
    }
  };
  walk(null, '');
  return out;
}
