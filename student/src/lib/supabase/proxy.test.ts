import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { updateSession } from './proxy';

const db = vi.hoisted(() => ({ auth: { getUser: vi.fn() }, rpc: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => db }));

const visit = (path: string) => updateSession(new NextRequest('https://example.invalid' + path));
beforeEach(() => {
  vi.resetAllMocks();
  db.auth.getUser.mockResolvedValue({data:{user:{id:'student'}}});
});

it.each(['/dashboard','/profile','/messages'])('checks suspension and restoration on %s', async path => {
  db.rpc.mockResolvedValueOnce({data:{authenticated:true,blocked:true}})
    .mockResolvedValueOnce({data:{authenticated:true,blocked:false}});
  const blocked = await visit(path);
  expect(blocked.status).toBe(307);
  expect(blocked.headers.get('location')).toBe('https://example.invalid/account-access');
  expect((await visit('/account-access')).status).toBe(200);
  const restored = await visit(path);
  expect(restored.headers.get('x-middleware-next')).toBe('1');
  expect(db.rpc.mock.calls).toEqual([['mm_portal_access'],['mm_portal_access']]);
});

it('returns an uncached denial for blocked accounts and failed access checks', async () => {
  db.rpc.mockResolvedValueOnce({data:{blocked:true}}).mockResolvedValueOnce({error:{message:'internal'}});
  for (const path of ['/api/student/purchases/proof', '/api/student/exams/submit']) {
    const response = await visit(path);
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toContain('internal');
  }
});

it('handles an expired session before requesting portal access', async () => {
  db.auth.getUser.mockResolvedValue({data:{user:null}});
  expect((await visit('/api/student/purchases/proof')).status).toBe(401);
  expect((await visit('/messages')).headers.get('location')).toBe('https://example.invalid/login?next=%2Fmessages');
  expect(db.rpc).not.toHaveBeenCalled();
});
