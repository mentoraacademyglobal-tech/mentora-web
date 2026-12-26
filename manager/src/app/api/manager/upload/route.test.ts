import { expect, it, vi } from 'vitest';
import { POST } from './route';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), auth: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ requireManager: mock.auth }));
vi.mock('@/lib/demo', () => ({ demoMode: false }));

function send(bytes: string | Uint8Array<ArrayBuffer>) {
  const body = new FormData();
  body.append('category', 'resource');
  body.append('file', new File([bytes], 'resource.pdf', { type: 'application/pdf' }));
  return POST(new Request('https://example.org', { method: 'POST', body }));
}
it('requires the module grant, shared slot, size and signature before writing private resources', async () => {
  const from = vi.fn(() => ({ upload: mock.upload }));
  const auth = { authorized: true, user: { id: 'staff' }, organisationId: 'org',
    supabase: { rpc: mock.rpc, storage: { from } } };
  mock.auth.mockResolvedValueOnce({ ...auth, role: 'finance_admin' })
    .mockResolvedValue({ ...auth, role: 'content_manager' });
  mock.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ error: {} })
    .mockResolvedValue({ data: true });
  expect((await send('%PDF-')).status).toBe(403);
  expect((await send('%PDF-')).status).toBe(503);
  expect((await send('invalid')).status).toBe(400);
  expect((await send(new Uint8Array(10485761))).status).toBe(400);
  expect(from).not.toHaveBeenCalled();
  mock.upload.mockResolvedValue({ data: { path: 'org/resource/sample.pdf' } });
  expect((await send('%PDF-')).status).toBe(200);
  expect(from).toHaveBeenCalledWith('mentora-manager-media');
  expect(mock.upload).toHaveBeenCalledWith(expect.stringMatching(/^org\/resource\/.+\.pdf$/),
    expect.any(Uint8Array), { contentType: 'application/pdf', upsert: false });
});
