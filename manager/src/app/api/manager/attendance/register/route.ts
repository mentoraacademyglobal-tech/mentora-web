import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {managerContext} from '@/lib/api';

const uuid=z.string().uuid();
const read=z.object({session:uuid.optional(),page:z.coerce.number().int().min(0).max(100000).default(0)}).strict();
const write=z.object({session:uuid,student:uuid,mark:z.enum(['present','late','absent','excused'])}).strict();

async function register(request:NextRequest,save:boolean){
  const {auth,error}=await managerContext('attendance',save?'write':'read');
  if(error)return error;
  const input=save ? write.safeParse(await request.json().catch(()=>null))
    : read.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if(!input.success)return NextResponse.json({error:'Invalid attendance request.'},{status:400});
  const fields=input.data;
  const {data,error:failure}=await auth.supabase.rpc('mm_session_attendance',{
    p_org:auth.organisationId,p_session:fields.session??null,
    ...('student' in fields ? {p_student:fields.student,p_mark:fields.mark} : {p_page:fields.page})
  });
  if(failure){
    const denied=failure.code==='42501';
    return NextResponse.json({error:denied?'Check your assignment and the active class roster.':'Attendance unavailable. Refresh and try again.'},
      {status:denied?403:500});
  }
  return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
export function GET(request:NextRequest){return register(request,false);}
export function POST(request:NextRequest){return register(request,true);}
