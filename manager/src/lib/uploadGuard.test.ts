import { expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { guardedForm } from './uploadGuard';

function send(rpc: ReturnType<typeof vi.fn>, size = 5, id = crypto.randomUUID()) {
  const body = new FormData();
  body.append('file', new File([new Uint8Array(size)], 'test.pdf'));
  return guardedForm(new Request('https://example.org', { method: 'POST', body }),
    { rpc } as unknown as SupabaseClient, id, 5);
}

it.each([[false, 429], [null, 503], ['true', 503]])('handles quota result %s', async (data, status) => {
  expect(await send(vi.fn().mockResolvedValue({ data }))).toMatchObject({ status });
});
it('fails closed on transport or database failure', async () => {
  expect(await send(vi.fn().mockRejectedValue(new Error()))).toMatchObject({ status: 503 });
  expect(await send(vi.fn().mockResolvedValue({ data: true, error: {} }))).toMatchObject({ status: 503 });
});
it('limits streamed envelopes independently of content-length', async () => {
  expect(await send(vi.fn().mockResolvedValue({ data: true }), 65536)).toMatchObject({ status: 413 });
});
it('stops the thirteenth local attempt before calling the shared quota', async () => {
  const rpc = vi.fn().mockResolvedValue({ data: true });
  const id = crypto.randomUUID();
  for (let i = 0; i < 12; i++) expect(await send(rpc, 5, id)).toBeInstanceOf(FormData);
  expect(await send(rpc, 5, id)).toMatchObject({ status: 429 });
  expect(rpc).toHaveBeenCalledTimes(12);
  expect(rpc).toHaveBeenCalledWith('mm_take_upload_slot');
});
