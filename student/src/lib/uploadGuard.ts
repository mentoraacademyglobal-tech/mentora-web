import type { SupabaseClient } from '@supabase/supabase-js';

const bursts = new Map<string, { until: number; attempts: number }>();
const unavailable = () => Response.json({ error: 'Uploads temporarily unavailable' }, { status: 503 });
const limited = () => Response.json({ error: 'Please retry in a minute' }, {
  status: 429, headers: { 'Retry-After': '60' },
});

// Keep this module identical in both independently deployed portals.
export async function guardedForm(request: Request, db: SupabaseClient, id: string, fileLimit: number) {
  const limit = fileLimit + 64 * 1024;
  const length = request.headers.get('content-length');
  const tooLarge = () => Response.json({ error: 'Upload too large' }, { status: 413 });
  const invalid = () => Response.json({ error: 'Invalid multipart upload' }, { status: 400 });
  if (length && Number(length) > limit) return tooLarge();
  const type = request.headers.get('content-type') ?? '';
  if (!request.body || !/^multipart\/form-data\s*;/i.test(type)) return invalid();

  const now = Date.now();
  if (bursts.size >= 4096) {
    for (const [key, slot] of bursts) if (slot.until <= now) bursts.delete(key);
    if (!bursts.has(id) && bursts.size >= 4096) return unavailable();
  }
  let slot = bursts.get(id);
  if (!slot || now >= slot.until) {
    slot = { until: now + 60000, attempts: 0 };
    bursts.set(id, slot);
  }
  if (++slot.attempts > 12) return limited();
  try {
    const { data, error } = await db.rpc('mm_take_upload_slot');
    if (error || typeof data !== 'boolean') return unavailable();
    if (!data) return limited();
  } catch {
    return unavailable();
  }

  // Also enforce the envelope on streamed requests without a length header.
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        return tooLarge();
      }
      chunks.push(new Uint8Array(value));
    }
    return await new Response(new Blob(chunks), { headers: { 'Content-Type': type } }).formData();
  } catch {
    return invalid();
  } finally {
    reader.releaseLock();
  }
}
