import {z} from 'zod';
import {studentSession,createClient} from '@/lib/supabase/server';

const schemas={
  create:z.strictObject({name:z.string().trim().min(3).max(180),description:z.string().trim().min(5).max(3000),course_id:z.uuid().nullish()}),
  reply:z.strictObject({content:z.string().trim().min(2).max(3000)}),
  report:z.strictObject({post:z.uuid().optional(),reason:z.string().trim().min(3).max(500)})
};

export async function discuss(request:Request,action:keyof typeof schemas,id?:string){
  const {selected}=await studentSession();
  const denied=()=>Response.json({error:'Discussion unavailable. Check your academy and enrolment.'},{status:403});
  if(!selected || request.headers.get('x-mentora-student-academy')!==selected.id)return denied();
  const parsed=schemas[action].safeParse(await request.json().catch(()=>null));
  if(!parsed.success || (action!=='create'&&!z.uuid().safeParse(id).success))
    return Response.json({error:'Check the discussion details and length.'},{status:400});
  const input=parsed.data;
  const {data,error}=await (await createClient()).rpc('mm_discussion',{
    p_org:selected.id,p_role:'student',p_action:action,p_thread:id??null,
    ...('name' in input?{p_course:input.course_id??null,p_title:input.name,p_text:input.description}
      :'reason' in input?{p_post:input.post??null,p_text:input.reason}:{p_text:input.content})
  });
  if(error)return error.code==='42501'?denied():Response.json({error:'Unable to save. Please retry.'},{status:503});
  return Response.json({success:true,...(action==='create'?{thread:data}:action==='reply'?{post:data}:{})});
}
