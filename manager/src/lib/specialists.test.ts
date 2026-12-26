import { expect, it } from 'vitest';
import { canAccess, getPermissionsForRole } from './permissions';

it.each([
  ['academic_admin', 'exams', 'invoices'],
  ['finance_admin', 'invoices', 'exams'],
  ['content_manager', 'resources', 'products'],
  ['inventory_manager', 'products', 'resources'],
  ['teacher', 'attendance', 'invoices'],
])('%s navigation matches module grants', (role, allowed, denied) => {
  expect(canAccess(role, allowed, 'write')).toBe(true);
  expect(getPermissionsForRole(role)).toContain(allowed + '.write');
  expect(canAccess(role, denied)).toBe(false);
  expect(canAccess(role, 'roles', 'write')).toBe(false);
});
