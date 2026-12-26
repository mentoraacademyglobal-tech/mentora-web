import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(request:Request){
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return NextResponse.json({error:'Sign in required'},{status:401});
  const body=await request.json().catch(()=>null);
  if(!body || typeof body!=='object' || typeof body.attempt_id!=='string'||!UUID.test(body.attempt_id) ||
     !body.answers || typeof body.answers!=='object' || Array.isArray(body.answers))
    return NextResponse.json({error:'Invalid submission'},{status:400});
  const answers:Record<string,string>={};
  for (const [key,value] of Object.entries(body.answers)) {
    if(!UUID.test(key)||typeof value!=='string'||value.length>300)
      return NextResponse.json({error:'Invalid answer'},{status:400});
    answers[key]=value;
  }
  const {data,error}=await supabase.rpc('mm_finish_exam',{p_attempt:body.attempt_id,p_answers:answers});
  if(error)return NextResponse.json({error:'Unable to submit this attempt. Please check your exam access.'},{status:403});
  // The runner clears its local draft on success. Require a complete grade first.
  if (!Number.isFinite(data?.score) || !Number.isFinite(data?.total) ||
      (data.submitted !== undefined && data.submitted !== true))return NextResponse.json({error:'Submission was not confirmed. Please retry.'},{status:502});
  return NextResponse.json({score:data.score,total:data.total,submitted:true},{headers:{'Cache-Control':'no-store'}});
}
