import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { requireManager } from './supabase';

const db = vi.hoisted(() => ({ auth: { getUser: vi.fn() }, from: vi.fn() }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => db }));
vi.mock('next/headers', () => ({ cookies: async () => ({}) }));

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'unused-in-mock');
  db.auth.getUser.mockResolvedValue({ data: { user: { id: 'staff' } } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function memberships() {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn(),
  };
  db.from.mockReturnValue(query);
  return query;
}

it('checks active staff memberships again after suspension and restoration', async () => {
  const query = memberships();
  const active = { data: [{ role: 'admin', organisation_id: 'academy' }] };
  query.limit.mockResolvedValueOnce(active).mockResolvedValueOnce({data:[]}).mockResolvedValueOnce(active);
  expect((await requireManager()).authorized).toBe(true);
  expect(await requireManager()).toMatchObject({authorized:false, organisationId:null, role:null});
  expect((await requireManager()).authorized).toBe(true);
  expect(query.eq.mock.calls).toEqual(Array(3).fill([['user_id','staff'], ['status','active']]).flat());
  expect(query.in).toHaveBeenCalledWith('role', expect.arrayContaining(['admin','teacher']));
  expect(query.in.mock.calls[0][1]).not.toContain('student');
  expect(query.in.mock.calls[0][1]).not.toContain('parent');
});

it('keeps the selected role and organization together after role changes', async () => {
  const query = memberships();
  const teaching = {role:'teacher', organisation_id:'first'};
  query.limit.mockResolvedValueOnce({data:[teaching, {role:'finance_admin', organisation_id:'second'}]})
    .mockResolvedValueOnce({data:[teaching]});
  expect(await requireManager()).toMatchObject({role:'finance_admin', organisationId:'second'});
  expect(await requireManager()).toMatchObject({role:'teacher', organisationId:'first'});
});

it('does not query memberships after logout', async () => {
  db.auth.getUser.mockResolvedValue({data:{user:null}});
  expect(await requireManager()).toMatchObject({authorized:false,user:null});
  expect(db.from).not.toHaveBeenCalled();
});

it('denies an unavailable membership check and logs only the diagnostic code', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  memberships().limit.mockResolvedValue({data:null,error:{code:'42501',message:'private diagnostic'}});
  expect((await requireManager()).authorized).toBe(false);
  expect(log.mock.calls).toEqual([['Manager role verification failed:', '42501']]);
});
