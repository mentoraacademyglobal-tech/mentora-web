import {createClient} from '@supabase/supabase-js';
import {NextRequest} from 'next/server';
import {it,expect,vi} from 'vitest';
import {POST} from '@/app/api/manager/[module]/route';
import {PATCH} from '@/app/api/manager/[module]/[id]/route';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const org='11111111-1111-4111-8111-111111111111';
const id='22222222-2222-4222-8222-222222222222';
const params=Promise.resolve({module:'courses',id});
const req=(fields:object)=>new NextRequest('https://example.invalid/',{method:'POST',body:JSON.stringify(fields)});
function setup(mode=''){
  const calls:Request[]=[];
  const send:typeof fetch=async(input,init)=>{
    const request=new Request(input,init);
    calls.push(request);
    const path=new URL(request.url).pathname;
    if(path.endsWith('/memberships'))return Response.json([]);
    if(path.includes('/rpc/'))return Response.json({code:mode,message:'private'},{status:400});
    if(path.endsWith('/syllabus_versions'))return Response.json(mode==='draft'?[]:[{id:'published'}]);
    if(path.endsWith('/subjects'))return Response.json([{id:'new'}]);
    if(request.method==='PATCH')return Response.json({id});
    return Response.json([{id,subject_id:'old',subjects:{name:'Old'}}]);
  };
  const db=createClient('https://example.invalid','test',{global:{fetch:send},auth:{persistSession:false}});
  manager.mockResolvedValue({authorized:true,role:'admin',organisationId:org,supabase:db});
  return calls;
}
it('only accepts active teacher memberships in the current academy',async()=>{
  const calls=setup();
  expect((await PATCH(req({tutor_id:id}),{params})).status).toBe(400);
  expect(calls).toHaveLength(1);
  const q=new URL(calls[0].url).searchParams;
  expect(q.get('organisation_id')).toBe('eq.'+org);
  expect(q.get('role')).toBe('eq.teacher');
  expect(q.get('status')).toBe('eq.active');
});
it('uses the latest published syllabus and saves the batch with the subject',async()=>{
  const calls=setup();
  expect((await PATCH(req({subject_name:'New',term:'Batch B'}),{params})).status).toBe(200);
  const q=new URL(calls.find(c=>c.url.includes('/syllabus_versions'))!.url).searchParams;
  expect(q.get('organisation_id')).toBe('eq.'+org);
  expect(q.get('subject_id')).toBe('eq.new');
  expect(q.get('status')).toBe('eq.published');
  expect(q.get('order')).toBe('created_at.desc,id.desc');
  expect(await calls.at(-1)!.json()).toEqual({term:'Batch B',subject_id:'new',syllabus_version_id:'published'});
});
it('does not remap a class to an unpublished version',async()=>{
  const calls=setup('draft');
  expect((await PATCH(req({subject_name:'New'}),{params})).status).toBe(400);
  expect(calls.every(r=>r.method==='GET')).toBe(true);
});
it.each(['M3101','M3102','M3103'])('reports %s without exposing SQL errors',async code=>{
  setup(code);
  const result=await POST(req({name:'Course',subject_name:'New'}),{params});
  expect(result.status).toBe(409);
  expect(await result.text()).not.toContain('private');
});
