import { expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), auth: vi.fn() }));
vi.mock('@/lib/auth', () => ({ requireUser: mock.auth }));

function send(bytes: string | Uint8Array<ArrayBuffer>) {
  const body = new FormData();
  body.append('file', new File([bytes], 'proof.pdf', { type: 'application/pdf' }));
  return POST(new NextRequest('https://example.org', { method: 'POST', body }));
}
it('scopes slips to active students and checks quota, size and contents before storage', async () => {
  const from = vi.fn(() => ({ upload: mock.upload }));
  const eq = vi.fn().mockReturnThis();
  const query = { select: vi.fn().mockReturnThis(), eq, limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValueOnce({ data: null }).mockResolvedValue({ data: { organisation_id: 'org' } }) };
  mock.auth.mockResolvedValue({ user: { id: 'learner' }, supabase: {
    from: () => query, rpc: mock.rpc, storage: { from },
  } });
  mock.rpc.mockResolvedValueOnce({ data: false }).mockResolvedValue({ data: true });
  expect((await send('%PDF-')).status).toBe(403);
  expect(eq).toHaveBeenCalledWith('status', 'active');
  expect(eq).toHaveBeenCalledWith('role', 'student');
  expect((await send('%PDF-')).status).toBe(429);
  expect((await send('invalid')).status).toBe(400);
  expect((await send(new Uint8Array(5242881))).status).toBe(400);
  expect(from).not.toHaveBeenCalled();
  mock.upload.mockResolvedValue({ data: { path: 'org/slips/learner/sample.pdf' } });
  expect((await send('%PDF-')).status).toBe(200);
  expect(from).toHaveBeenCalledWith('mentora-manager-media');
  expect(mock.upload).toHaveBeenCalledWith(expect.stringMatching(/^org\/slips\/learner\/.+\.pdf$/),
    expect.any(Uint8Array), { contentType: 'application/pdf', upsert: false });
});
