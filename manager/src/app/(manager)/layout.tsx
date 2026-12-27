import { redirect } from 'next/navigation';
import { demoMode } from '@/lib/demo';
import { managerForRender } from '@/lib/managerPage';
import { getPermissionsForRole } from '@/lib/permissions';
import Shell from '@/components/Shell';

export default async function ManagerLayout({children}:{children:React.ReactNode}) {
  let academy;
  let canSwitch=false;
  let permissions=['*'];
  let name='Administrator';
  if (!demoMode) {
    const result = await managerForRender();
    if (!result.authorized) redirect(result.needsAcademy?'/choose-academy':'/login');
    academy=result.academies.find(a=>a.id===result.organisationId);
    canSwitch=result.academies.length>1;
    permissions = getPermissionsForRole(result.role);
    const {data:profile}=await result.supabase.from('profiles').select('full_name').eq('id',result.user!.id).maybeSingle();
    name=profile?.full_name?.trim()||result.user?.email?.split('@')[0]||'Administrator';
  }
  return <Shell key={academy?.id} academy={academy} canSwitch={canSwitch} permissions={permissions} name={name}>{children}</Shell>;
}
