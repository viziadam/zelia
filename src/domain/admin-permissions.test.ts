import { describe, expect, it } from 'vitest';
import { ADMIN_AREAS, canAccess } from './admin-permissions';

describe('admin permissions', () => {
  it('lets the owner access everything', () => {
    for (const a of ADMIN_AREAS) expect(canAccess('OWNER', a)).toBe(true);
  });
  it('keeps settings, integrations, reports and the audit log away from the operator', () => {
    for (const a of ['settings', 'integrations', 'reports', 'audit'] as const)
      expect(canAccess('OPERATOR', a)).toBe(false);
  });
  it('lets the operator work with orders, products and marketing', () => {
    for (const a of ['orders', 'products', 'marketing', 'dashboard', 'growth'] as const)
      expect(canAccess('OPERATOR', a)).toBe(true);
  });
});
