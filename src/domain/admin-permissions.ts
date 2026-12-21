export type AdminRole = 'OWNER' | 'OPERATOR';

export const ADMIN_AREAS = [
  'dashboard',
  'orders',
  'products',
  'categories',
  'attributes',
  'customers',
  'marketing',
  'loyalty',
  'reviews',
  'content',
  'reports',
  'integrations',
  'settings',
  'audit',
  'growth',
] as const;
export type AdminArea = (typeof ADMIN_AREAS)[number];

/** Operator: orders, products, marketing, growth (view and draft work, SPEC-GROWTH 4; approvals and AI settings stay owner-only) (SPEC 5.11); settings, integrations, reports and the audit log are owner-only. */
const OPERATOR_AREAS: ReadonlySet<AdminArea> = new Set([
  'dashboard',
  'orders',
  'products',
  'categories',
  'attributes',
  'customers',
  'marketing',
  'loyalty',
  'reviews',
  'content',
  'growth',
]);

export function canAccess(role: AdminRole, area: AdminArea): boolean {
  return role === 'OWNER' || OPERATOR_AREAS.has(area);
}

export function isAdminArea(value: string): value is AdminArea {
  return (ADMIN_AREAS as readonly string[]).includes(value);
}
