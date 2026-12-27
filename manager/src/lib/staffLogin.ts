import type { SupabaseClient } from '@supabase/supabase-js';
import { STAFF_ROLES } from './permissions';

export async function signInStaff(client: SupabaseClient, email: string, password: string) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) return 'Unable to sign in. Check your email and password.';

  let message = 'Account setup is unavailable. Contact the academy.';
  try {
    const invitation = await client.rpc('mm_accept_staff_invitations');
    if (!invitation.error) {
      const membership = await client.from('memberships').select('organisation_id')
        .eq('user_id', data.user.id).eq('status', 'active')
        .in('role', [...STAFF_ROLES]).limit(1).maybeSingle();
      if (!membership.error && membership.data?.organisation_id) return null;
      if (!membership.error) message = 'This account does not have active access to the manager portal. Contact your academy administrator.';
    }
  } catch {
    // The identity was authenticated but authorization could not be established.
  }
  const result = await client.auth.signOut({ scope: 'local' });
  return result.error ? 'Sign-out failed. Close this session and retry.' : message;
}
