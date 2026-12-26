import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET } from './route';

const mock = vi.hoisted(() => ({
  user: vi.fn(), lookup: vi.fn(), sign: vi.fn(), bucket: vi.fn(), eq: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: mock.user },
    from: () => ({ select: vi.fn().mockReturnThis(), eq: mock.eq.mockReturnThis(), maybeSingle: mock.lookup }),
    storage: { from: mock.bucket.mockReturnValue({ createSignedUrl: mock.sign }) },
  }),
}));

const download = () => GET(new NextRequest('https://example.org'), { params: Promise.resolve({id:'lesson'}) });
const user = { id: 'student' };
const resource = { file_path: 'org/resource/file.pdf', status: 'published' };

it('requires a session and a visible published resource before requesting a link', async () => {
  mock.sign.mockClear();
  mock.user.mockResolvedValueOnce({data:{user:null}}).mockResolvedValue({data:{user}});
  mock.lookup.mockResolvedValueOnce({data:null}).mockResolvedValueOnce({error:{}});
  expect((await download()).status).toBe(401);
  expect((await download()).status).toBe(404);
  expect((await download()).status).toBe(403);
  expect(mock.eq).toHaveBeenCalledWith('status','published');
  expect(mock.sign).not.toHaveBeenCalled();
});

it('requests a fresh 60-second private link and respects subsequent storage denial', async () => {
  mock.user.mockResolvedValue({data:{user}});
  mock.lookup.mockResolvedValue({data:resource});
  const signedUrl = 'https://example.org/synthetic-download';
  mock.sign.mockResolvedValueOnce({data:{signedUrl}}).mockResolvedValueOnce({error:{}});
  const response = await download();
  expect(response.status).toBe(302);
  expect(response.headers.get('location')).toBe(signedUrl);
  expect(mock.bucket).toHaveBeenCalledWith('mentora-manager-media');
  expect(mock.sign).toHaveBeenCalledWith(resource.file_path,60);
  const denied = await download();
  expect(denied.status).toBe(403);
  expect(denied.headers.get('location')).toBeNull();
});
