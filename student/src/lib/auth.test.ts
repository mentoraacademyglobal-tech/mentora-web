import { expect, it, vi } from 'vitest';
import { getUserRoles, requireUser } from './auth';

const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn() }, rpc: vi.fn(), from: vi.fn(),
}));
vi.mock('./supabase/server', () => ({ studentSession: async()=>({selected:{id:"school"}}),createClient: async () => db }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(path); } }));

it('rechecks session and account access on suspension and restoration', async () => {
  db.auth.getUser.mockResolvedValue({ data: { user: { id: 'learner' } } });
  db.rpc.mockResolvedValueOnce({ data: { authenticated: true, blocked: true } })
    .mockResolvedValueOnce({ data: { authenticated: true, blocked: false } })
    .mockResolvedValueOnce({ error: {} });
  await expect(requireUser()).rejects.toThrow('/account-access');
  const { supabase, user } = await requireUser();
  const eq = vi.fn().mockReturnThis();
  db.from.mockReturnValue({ select: vi.fn().mockReturnThis(), eq, data: [{ role: 'student' }] });
  expect(await getUserRoles(supabase, user,"school")).toEqual(['student']);
  expect(eq).toHaveBeenCalledWith('organisation_id','school');
  expect(eq).toHaveBeenCalledWith('status', 'active');
  expect(eq).toHaveBeenCalledWith('user_id', 'learner');
  await expect(requireUser()).rejects.toThrow('/account-access');
  db.auth.getUser.mockResolvedValue({ data: { user: null } });
  await expect(requireUser()).rejects.toThrow('/login');
  expect(db.rpc).toHaveBeenCalledTimes(3);
});
