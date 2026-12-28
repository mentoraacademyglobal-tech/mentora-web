import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {managerContext} from '@/lib/api';

const read=z.object({assignment:z.uuid(),page:z.coerce.number().int().min(0).max(100000).default(0)}).strict();
const write=z.object({
  assignment:z.uuid(),version:z.uuid(),action:z.enum(['return','mark']),
  feedback:z.string().trim().min(1).max(4000),score:z.number().int().min(0).max(2147483647).nullable()
}).strict().refine(input=>input.action==='mark'||input.score===null);
const fail=(error:string,status:number)=>NextResponse.json({error},{status});

async function handle(request:NextRequest,review:boolean){
  const {auth,error:denied}=await managerContext('assessments',review?'write':'read');
  if(denied)return denied;
  const parsed=review ? write.safeParse(await request.json().catch(()=>null))
    :read.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if(!parsed.success)return fail('Check the assignment, score and feedback.',400);
  const input=parsed.data;
  const {data,error}=await auth.supabase.rpc('mm_coursework',{
    p_org:auth.organisationId,p_assignment:input.assignment,
    ...('feedback' in input ? {p_action:input.action,p_version:input.version,p_feedback:input.feedback,p_score:input.score}
      :{p_action:'queue',p_page:input.page})
  });
  if(error){
    if(error.code==='42501')return fail('Check publication status and your class assignment.',403);
    if(error.code==='M4001')return fail('This response changed or was reviewed. Reload before marking.',409);
    if(error.code==='M4002')return fail('The deadline has passed. Return for revision is closed.',409);
    if(error.code==='22023')return fail('Enter feedback and a valid whole-number score for graded work.',400);
    return fail('Could not access submissions. Please retry.',503);
  }
  return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
export function GET(request:NextRequest){return handle(request,false);}
export function POST(request:NextRequest){return handle(request,true);}
