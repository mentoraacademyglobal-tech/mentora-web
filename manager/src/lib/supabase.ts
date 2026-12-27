import { createServerClient } from '@supabase/ssr';
import { STAFF_ROLES } from './permissions';
import { ACADEMY_COOKIE, academyOptions, selectedAcademy, type Academy } from './academies';
import { cookies, headers } from 'next/headers';

export async function supabaseServer(send?:typeof fetch) {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local');
  return createServerClient(url, key, {
    global: send ? {fetch:send} : undefined,
    cookies: {
      getAll() { return cookieStore.getAll(); },
      setAll(items) {
        try { items.forEach(({name,value,options}) => cookieStore.set(name,value,options)); }
        catch { /* Read-only Server Component; proxy refreshes cookies. */ }
      }
    }
  });
}

/** Same source of truth as the student LMS: public.memberships, not mm_admin_memberships. */
export async function requireManager() {
  const supabase = await supabaseServer();
  const {data:{user},error:authError}=await supabase.auth.getUser();
  const denied={supabase,user:null,authorized:false,organisationId:null,role:null,academies:[] as Academy[],needsAcademy:false};
  if (authError || !user) return denied;
  // The inner join also requires the academy to be visible under Project B RLS.
  const {data,error,count}=await supabase.from('memberships')
    .select('organisation_id,role,organisations!inner(name,slug)',{count:'exact'})
    .eq('user_id',user.id)
    .eq('status','active')
    .in('role',[...STAFF_ROLES])
    .order('organisation_id').order('role');
  if(error) console.error('Manager role verification failed:',/^[0-9A-Z]{5}$/.test(error.code) ? error.code : 'unknown');
  // Never silently select a role from a truncated response.
  if(error || !data || data.length!==count) return denied;
  const academies=academyOptions(data);
  const cookie=(await cookies()).get(ACADEMY_COOKIE)?.value;
  const selected=selectedAcademy(academies,user.id,cookie);
  if(!selected) return {...denied,user,academies,needsAcademy:academies.length>0};
  // Another tab may have changed the session cookie since this page rendered.
  const rendered=(await headers()).get('x-mentora-academy');
  if(rendered!==null && rendered!==selected.id) return denied;
  return {supabase,user,authorized:true,organisationId:selected.id,role:selected.role,academies,needsAcademy:false};
}
