import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { ROLE_PERMISSIONS } from '@/lib/permissions';

const requireManager = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ requireManager }));
vi.mock('@/lib/demo', () => ({ demoMode: false }));

const id = 'f846cfac-45b8-4c99-99fe-ef85b1e86fdb';
function request(body: object) {
  return new NextRequest('https://example.org', { method: 'POST', body: JSON.stringify(body) });
}
function setup(role = 'admin') {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({data:[]}),
    update: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue({data:{id}}),
    maybeSingle: vi.fn().mockResolvedValue({data:{id}}),
  };
  const from = vi.fn(() => query);
  requireManager.mockResolvedValue({ authorized:true, role, organisationId:'academy',
    user:{id:'staff'}, supabase:{from} });
  return {from, query};
}

it('reads class and invitation lists for the current organization', async () => {
  const {from, query} = setup();
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(from.mock.calls).toEqual([['invite_codes'], ['classes']]);
  expect(query.eq.mock.calls).toEqual([['organisation_id','academy'], ['organisation_id','academy']]);
});

it('requires write permission to create or revoke even when the list is readable', async () => {
  const {from} = setup('viewer');
  ROLE_PERMISSIONS.viewer = ['invites.read'];
  try {
    expect((await GET()).status).toBe(200);
    from.mockClear();
    expect((await POST(request({action:'create'}))).status).toBe(403);
    expect((await POST(request({action:'revoke', id}))).status).toBe(403);
    expect(from).not.toHaveBeenCalled();
  } finally {
    delete ROLE_PERMISSIONS.viewer;
  }
});

it('does not create an invitation if the organization has no matching class', async () => {
  const {query} = setup();
  query.maybeSingle.mockResolvedValueOnce({data:null});
  expect((await POST(request({action:'create', class_id:id}))).status).toBe(400);
  expect(query.eq).toHaveBeenCalledWith('organisation_id','academy');
  expect(query.insert).not.toHaveBeenCalled();
});

it('creates limited-use codes and revokes only within the current organization', async () => {
  const {from, query} = setup();
  expect((await POST(request({action:'create', uses_left:2}))).status).toBe(201);
  expect(query.insert).toHaveBeenCalledWith(expect.objectContaining({
    organisation_id:'academy', created_by:'staff', uses_left:2, role:'student',
  }));
  expect((await POST(request({action:'revoke',id}))).status).toBe(200);
  expect(from.mock.calls).toEqual([['invite_codes'], ['invite_codes']]);
  expect(query.update).toHaveBeenCalledWith({uses_left:0});
  expect(query.eq.mock.calls).toEqual([['id',id], ['organisation_id','academy']]);
});
