import {operation,parameters,reply} from '@/lib/inbox';
import {requireManager} from '@/lib/supabase';

export async function POST(request:Request){
  const auth=await requireManager();
  if(!auth.authorized || !auth.organisationId || request.headers.get('x-mentora-academy')!==auth.organisationId)
    return new Response(null,{status:403});
  const parsed=operation.safeParse(await request.json().catch(()=>null));
  if(!parsed.success || parsed.data.link)return new Response(null,{status:400});
  const {data,error}=await auth.supabase.rpc('mm_inbox',{...parameters(parsed.data),
    p_role:auth.role,p_org:auth.organisationId});
  return reply(data,error?.code);
}
