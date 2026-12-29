import {z} from 'zod';
const operation=z.strictObject({link:z.uuid().optional(),item:z.uuid().optional()});
function reply(data:unknown,code?:string){
  return Response.json(code?null:data,{status:code?(code==='42501'?403:503):200,headers:{'Cache-Control':'private, no-store'}});
}
import {requireManager} from '@/lib/supabase';

export async function POST(request:Request){
  const auth=await requireManager();
  if(!auth.authorized || !auth.organisationId || request.headers.get('x-mentora-academy')!==auth.organisationId)
    return new Response(null,{status:403});
  const parsed=operation.safeParse(await request.json().catch(()=>null));
  if(!parsed.success || parsed.data.link)return new Response(null,{status:400});
  const {data,error}=await auth.supabase.rpc('mm_updates',{p_link:null,p_item:parsed.data.item??null,
    p_role:auth.role,p_org:auth.organisationId});
  return reply(data,error?.code);
}
