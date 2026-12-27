import { expect, it, vi } from 'vitest';
import { createIdentityClient } from './server';

const calls = vi.hoisted(() => [] as string[]);
vi.mock('next/server', () => ({ connection: async () => { await Promise.resolve(); calls.push('request'); } }));
vi.mock('next/headers', () => ({ cookies: async () => { calls.push('cookies'); return {}; } }));
vi.mock('@/lib/env', () => ({ env: {} }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => calls.push('session') }));

it('waits for the request before reading cookies and initializing the session', async () => {
  await createIdentityClient();
  expect(calls).toEqual(['request', 'cookies', 'session']);
});
