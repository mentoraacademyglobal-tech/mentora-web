import {z} from 'zod';
import {requireManager} from '@/lib/supabase';
import {canAccess} from '@/lib/permissions';

const page=z.number().int().min(0).max(100000);
const operation=z.union([
  z.strictObject({action:z.literal('list'),page}),
  z.strictObject({action:z.literal('review'),thread:z.uuid(),page}),
  z.strictObject({action:z.literal('reply'),thread:z.uuid(),text:z.string().trim().min(2).max(3000)}),
  z.strictObject({action:z.enum(['close','reopen','hide','restore','dismiss']),thread:z.uuid(),
    post:z.uuid().optional(),text:z.string().trim().min(3).max(500)})
]);
export async function POST(request:Request){
  const auth=await requireManager();
  if(!auth.authorized || !auth.organisationId || request.headers.get('x-mentora-academy')!==auth.organisationId
    || !canAccess(auth.role,'forum','write'))return new Response(null,{status:403});
  const parsed=operation.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const input=parsed.data;
  const {data,error}=await auth.supabase.rpc('mm_discussion',{
    p_org:auth.organisationId,p_role:auth.role,p_action:input.action,
    p_thread:'thread' in input?input.thread:null,p_post:'post' in input?input.post:null,
    p_text:'text' in input?input.text:null,p_page:'page' in input?input.page:0
  });
  if(error)return new Response(null,{status:error.code==='42501'?403:error.code==='22023'?409:503});
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
