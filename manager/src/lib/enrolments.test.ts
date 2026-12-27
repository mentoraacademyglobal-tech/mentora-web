import {createClient} from '@supabase/supabase-js';
import {NextRequest} from 'next/server';
import {expect,it,vi} from 'vitest';
import {POST} from '@/app/api/manager/[module]/route';
import {PATCH} from '@/app/api/manager/[module]/[id]/route';
import {POST as workspace} from '@/app/api/manager/student-workspace/[id]/route';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const student='11111111-1111-4111-8111-111111111111';
const course='22222222-2222-4222-8222-222222222222';
const id='33333333-3333-4333-8333-333333333333';
const org='44444444-4444-4444-8444-444444444444';
const fields={student_id:student,class_id:course};
const params=Promise.resolve({module:'enrollments',id});
const request=(body:object)=>new NextRequest('https://example.invalid/',{method:'POST',body:JSON.stringify(body)});
const add=()=>POST(request(fields),{params});
const edit=(status:string)=>PATCH(request({status}),{params});
const action=(body:object)=>workspace(request(body),{params:Promise.resolve({id:student})});

function setup(mode='',role='admin'){
  const calls:Request[]=[];
  const send:typeof fetch=async(input,init)=>{
    const req=new Request(input,init);
    calls.push(req);
    const url=new URL(req.url);
    const row={id,...fields,organisation_id:org,status:'paused'};
    if(url.pathname.endsWith('/memberships')){
      const inactive=mode==='suspended' && url.searchParams.has('status');
      return Response.json(inactive?[]:[{id,user_id:student,status:mode==='suspended'?'suspended':'active'}]);
    }
    if(url.pathname.endsWith('/classes'))return Response.json(mode==='closed'?[]:[{id:course}]);
    if(req.method==='GET')return Response.json(mode==='other'?[]:[row]);
    if(mode==='duplicate')return Response.json({code:'23505'},{status:409});
    if(req.method==='PATCH')return Response.json(mode==='race'?[]:[row]);
    return Response.json(row,{status:201});
  };
  const db=createClient('https://example.invalid','test',{global:{fetch:send},auth:{persistSession:false}});
  manager.mockResolvedValue({authorized:true,role,organisationId:org,supabase:db});
  return calls;
}

it('creates only for an active student and an eligible class in the selected academy',async()=>{
  const calls=setup();
  expect((await add()).status).toBe(201);
  const [member,klass,write]=calls;
  for(const req of [member,klass])expect(new URL(req.url).searchParams.get('organisation_id')).toBe('eq.'+org);
  const filters=new URL(member.url).searchParams;
  expect(filters.get('role')).toBe('eq.student');
  expect(filters.get('status')).toBe('eq.active');
  expect(filters.get('user_id')).toBe('eq.'+student);
  expect(new URL(klass.url).searchParams.get('status')).toBe('in.(active,published)');
  expect(await write.json()).toEqual({...fields,organisation_id:org,status:'active',ended_on:null});
});
it.each(['suspended','closed'])('blocks creation and reactivation through both routes for %s',async mode=>{
  const calls=setup(mode);
  for(const result of [await add(),await edit('active'),await action({action:'enroll',class_id:course}),
    await action({action:'set_status',enrolment_id:id,status:'active'})])expect(result.status).toBe(409);
  expect(calls.every(req=>req.method==='GET')).toBe(true);
});
it('does not turn a duplicate enrolment into an update',async()=>{
  const calls=setup('duplicate');
  expect((await action({action:'enroll',class_id:course})).status).toBe(409);
  expect(calls.some(r=>r.method==='PATCH')).toBe(false);
});
it('clears the end date on explicit reactivation and scopes the update to the original row',async()=>{
  const calls=setup();
  expect((await action({action:'set_status',enrolment_id:id,status:'active'})).status).toBe(200);
  const write=calls.at(-1)!;
  expect(await write.json()).toEqual({status:'active',ended_on:null});
  const filters=new URL(write.url).searchParams;
  for(const [key,value] of Object.entries({...fields,id,organisation_id:org,status:'paused'})){
    expect(filters.get(key)).toBe('eq.'+value);
  }
});
it('allows closing a suspended enrolment and records its end date',async()=>{
  const calls=setup('suspended');
  expect((await edit('left')).status).toBe(200);
  expect(await calls.at(-1)!.json()).toEqual({status:'left',ended_on:expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)});
});
it('rejects stale writes and missing rows',async()=>{
  setup('race');
  expect((await edit('active')).status).toBe(409);
  setup('other');
  expect((await edit('active')).status).toBe(404);
});
it.each(['teacher','academic_admin','finance_admin'])('keeps %s out of enrolment writes',async role=>{
  const calls=setup('',role);
  expect((await add()).status).toBe(403);
  expect((await edit('active')).status).toBe(403);
  expect((await action({action:'enroll',class_id:course})).status).toBe(403);
  expect(calls).toHaveLength(0);
});

it.each(['M3001','M3002'])('returns a safe conflict for both payment approval routes on %s',async code=>{
  const {POST:review}=await import('@/app/api/manager/actions/route');
  const db={
    rpc:vi.fn().mockResolvedValue({error:{code,message:'private error'}}),
    from:()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{id}})})
  };
  manager.mockResolvedValue({authorized:true,role:'finance_admin',organisationId:org,supabase:db});
  const results=[
    await review(request({module:'invoices',action:'approve',id})),
    await PATCH(request({status:'approved'}),{params:Promise.resolve({module:'invoices',id})})
  ];
  for(const response of results){
    expect(response.status).toBe(409);
    expect(await response.text()).not.toContain('private error');
  }
  expect(db.rpc).toHaveBeenCalledTimes(2);
});
