import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {createClient,studentSession} from '@/lib/supabase/server';

const read=z.object({assignment:z.uuid(),page:z.coerce.number().int().min(0).max(100000).default(0)}).strict();
const write=z.object({assignment:z.uuid(),version:z.uuid().nullable(),answer:z.string().trim().min(1).max(12000)}).strict();
const fail=(error:string,status:number)=>NextResponse.json({error},{status});

async function handle(request:NextRequest,submit:boolean){
  const {selected}=await studentSession();
  if(!selected || selected.id!==request.headers.get('x-mentora-student-academy'))return fail('Check your academy.',403);
  const parsed=submit ? write.safeParse(await request.json().catch(()=>null))
    :read.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if(!parsed.success)return fail('Check your assignment and answer length.',400);
  const input=parsed.data;
  const db=await createClient();
  const {data,error}=await db.rpc('mm_coursework',{
    p_org:selected.id,p_assignment:input.assignment,
    ...('answer' in input ? {p_action:'submit',p_version:input.version,p_answer:input.answer}
      :{p_action:'mine',p_page:input.page})
  });
  if(error){
    if(error.code==='42501')return fail('Assignment access unavailable. Check your enrolment.',403);
    if(error.code==='M4001')return fail('Your submission changed or was marked. Reload to see the latest version.',409);
    if(error.code==='M4002')return fail('The deadline has passed.',409);
    if(error.code==='22023')return fail('Enter a valid answer.',400);
    return fail('Coursework unavailable. Please retry.',503);
  }
  return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
export function GET(request:NextRequest){return handle(request,false);}
export function POST(request:NextRequest){return handle(request,true);}
