import { beforeEach, expect, it, vi } from 'vitest';
import { requireModulePage } from './managerPage';
import { STAFF_ROLES, canAccess, getPermissionsForRole } from './permissions';
import { moduleBySlug, modules } from './modules';

const manager = vi.hoisted(() => vi.fn());
vi.mock('./supabase', () => ({requireManager: manager}));
vi.mock('./demo', () => ({demoMode:false}));
vi.mock('next/navigation', () => ({redirect: (url:string) => { throw new Error(url); }}));
beforeEach(() => manager.mockReset());

it('redirects a signed-out staff member to login',async()=>{
  manager.mockResolvedValue({authorized:false});
  await expect(requireModulePage('admins')).rejects.toThrow('/login');
});

it.each([
  ['admin','admins',false],
  ['super_admin','admins',true],
  ['teacher','courses',false],
  ['finance_admin','students',false],
  ['academic_admin','courses',true],
  ['inventory_manager','products',true],
  ['content_manager','resources',true],
] as const)('resolves %s controls on %s',async(role,slug,canWrite)=>{
  manager.mockResolvedValue({authorized:true,role});
  expect(await requireModulePage(slug)).toEqual({canWrite});
});

it.each(['teacher','finance_admin','academic_admin','content_manager','inventory_manager'])(
  'redirects %s away from staff role management', async role=>{
    manager.mockResolvedValue({authorized:true,role});
    await expect(requireModulePage('admins')).rejects.toThrow('/dashboard');
  });

it('matches navigation visibility to server read rules across the module registry',()=>{
  for(const role of [...STAFF_ROLES,'student','parent',null]){
    const nav=getPermissionsForRole(role);
    for(const {slug} of modules){
      expect(nav.includes('*')||nav.includes(slug+'.read')).toBe(canAccess(role,slug));
    }
  }
  expect(moduleBySlug.admins.fields.find(f=>f.key==='role')?.options).toEqual(STAFF_ROLES);
});

it('redirects unscoped staff to the academy chooser before rendering a module',async()=>{
  manager.mockResolvedValue({authorized:false,needsAcademy:true});
  await expect(requireModulePage('admins')).rejects.toThrow('/choose-academy');
});
