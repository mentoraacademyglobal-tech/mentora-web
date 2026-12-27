import type {SupabaseClient} from '@supabase/supabase-js';
import {NextResponse} from 'next/server';
import {z} from 'zod';

const statusSchema=z.enum(['active','paused','left']);
type Status=z.infer<typeof statusSchema>;
const error=(message:string,status=400)=>NextResponse.json({error:message},{status});

export function enrolmentConflict(code?:string) {
  if(code==='M3001')return error('Check the student membership and class availability in this academy.',409);
  if(code==='M3002')return error('The enrolment is paused or ended. Ask an administrator to review it before retrying approval.',409);
  return null;
}

function dates(status:Status) {
  return {status,ended_on:status==='left' ? new Date().toISOString().slice(0,10) : null};
}

// Both Manager entry points must check the actual student and class, including
// when an edit supplies only the enrolment ID. Inactive records can still close.
async function eligibility(db:SupabaseClient,org:string,student:string,course:string) {
  const [member,klass]=await Promise.all([
    db.from('memberships').select('id').eq('organisation_id',org).eq('user_id',student)
      .eq('role','student').eq('status','active').maybeSingle(),
    db.from('classes').select('id').eq('organisation_id',org).eq('id',course)
      .in('status',['active','published']).maybeSingle()
  ]);
  if(member.error || klass.error)return error('Could not verify enrolment eligibility. Please retry.',503);
  if(!member.data)return error('An active student membership in this academy is required.',409);
  if(!klass.data)return error('Choose an active or published class in this academy.',409);
  return null;
}

export async function createEnrolment(db:SupabaseClient,org:string,fields:Record<string,unknown>,workspace=false) {
  const parsed=z.object({student_id:z.uuid(),class_id:z.uuid(),status:statusSchema.default('active')}).safeParse(fields);
  if(!parsed.success)return error('Choose a student, class and valid enrolment status.');
  const {student_id,class_id,status}=parsed.data;
  const denied=await eligibility(db,org,student_id,class_id);
  if(denied)return denied;
  // The unique class/student constraint also protects concurrent submissions.
  // Never turn a duplicate insert into an implicit reactivation.
  const result=await db.from('enrolments').insert({organisation_id:org,student_id,class_id,...dates(status)})
    .select().single();
  if(result.error?.code==='23505')return error('This enrolment already exists. Review its status before reactivating it.',409);
  if(result.error)return enrolmentConflict(result.error.code) ?? error('Unable to create the enrolment.');
  return NextResponse.json(workspace ? {enrolment:{id:result.data.id},message:'Student enrolled successfully.'} : result.data,{status:201});
}

export async function changeEnrolment(db:SupabaseClient,org:string,id:string,value:unknown,student?:string) {
  const parsed=statusSchema.safeParse(value);
  if(!parsed.success)return error('Choose a valid enrolment status.');
  const status=parsed.data;
  let lookup=db.from('enrolments').select('*').eq('organisation_id',org).eq('id',id);
  if(student)lookup=lookup.eq('student_id',student);
  const {data:row,error:readError}=await lookup.maybeSingle();
  if(readError)return error('Could not load the enrolment.',503);
  if(!row)return error('Enrolment not found in this academy.',404);
  if(status===row.status)return NextResponse.json(student ? {message:'No change needed.'} : row);
  if(status==='active'){
    const denied=await eligibility(db,org,row.student_id,row.class_id);
    if(denied)return denied;
  }
  const result=await db.from('enrolments').update(dates(status))
    .eq('organisation_id',org).eq('id',id).eq('student_id',row.student_id)
    .eq('class_id',row.class_id).eq('status',row.status).select().maybeSingle();
  if(result.error)return enrolmentConflict(result.error.code) ?? error('Unable to update the enrolment.');
  if(!result.data)return error('The enrolment changed. Refresh before trying again.',409);
  return NextResponse.json(student ? {enrolment:{id,status},message:'Enrolment set to '+status+'.'} : result.data);
}
