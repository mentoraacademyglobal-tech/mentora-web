import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {managerContext} from '@/lib/api';

const filters=z.object({
  from:z.iso.date(),to:z.iso.date(),search:z.string().trim().max(100).default(''),
  page:z.string().regex(/^\d+$/).default('0').transform(Number).pipe(z.number().max(100000))
}).strict().refine(({from,to})=>from<=to && Date.parse(to)-Date.parse(from)<=365*86400000);

export async function GET(request:NextRequest){
  const {auth,error}=await managerContext('attendance');
  if(error)return error;
  const parsed=filters.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if(!parsed.success)return NextResponse.json({error:'Choose a valid date range of up to 366 days and check your filters.'},{status:400});
  const {from,to,search,page}=parsed.data;
  const {data,error:failure}=await auth.supabase.rpc('mm_attendance_report',{
    p_org:auth.organisationId,p_from:from,p_to:to,p_search:search,p_page:page
  });
  if(failure)return NextResponse.json({error:'Unable to load attendance. Check your access and try again.'},
    {status:failure.code==='42501'?403:500});
  return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}});
}
