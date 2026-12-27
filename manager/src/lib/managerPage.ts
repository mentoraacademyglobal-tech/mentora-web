import { cache } from 'react';
import { redirect } from 'next/navigation';
import { demoMode } from './demo';
import { canAccess } from './permissions';
import { requireManager } from './supabase';

// Share the identity within one server render. API calls recheck membership independently.
export const managerForRender = cache(requireManager);

export async function requireModulePage(slug: string) {
  if (demoMode) return { canWrite: true };
  const auth = await managerForRender();
  if (!auth.authorized) redirect(auth.needsAcademy?'/choose-academy':'/login');
  if (!canAccess(auth.role, slug, 'read')) redirect('/dashboard');
  return { canWrite: canAccess(auth.role, slug, 'write') };
}
