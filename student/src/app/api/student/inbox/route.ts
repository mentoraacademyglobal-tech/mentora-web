import {operation,parameters,reply} from '@/lib/inbox';
import {studentSession,createIdentityClient,createClient} from '@/lib/supabase/server';

export async function POST(request:Request){
  const {selected,isParent}=await studentSession();
  const parsed=operation.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const op=parsed.data;
  if(op.link ? !isParent : (!selected || request.headers.get('x-mentora-student-academy')!==selected.id))
    return new Response(null,{status:403});
  const db=op.link?await createIdentityClient():await createClient();
  const {data,error}=await db.rpc('mm_inbox',{...parameters(op),
    p_role:op.link?'parent':'student',p_org:op.link?null:selected?.id});
  return reply(data,error?.code);
}
