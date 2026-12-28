import {createClient} from '@supabase/supabase-js';
import {NextRequest} from 'next/server';
import {expect,it,vi} from 'vitest';
import {GET} from '@/app/api/manager/student-workspace/[id]/route';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const id='11111111-1111-4111-8111-111111111111';
const org='22222222-2222-4222-8222-222222222222';
const params=Promise.resolve({id});
const get=(query:string)=>GET(new NextRequest('https://example.invalid/?picker=classes&'+query),{params});

function setup(role='admin',status='active'){
  const calls:URL[]=[];
  const send:typeof fetch=async(input,init)=>{
    const url=new URL(new Request(input,init).url);
    calls.push(url);
    if(url.pathname.endsWith('/memberships'))return Response.json([{id,status}]);
    const offset=Number(url.searchParams.get('offset'));
    const courses=Array.from({length:526},(_,i)=>({id:String(i),name:'Physics '+i,term:'A'}));
    return Response.json(courses.slice(offset,offset+Number(url.searchParams.get('limit'))));
  };
  const supabase=createClient('https://example.invalid','test',{global:{fetch:send},auth:{persistSession:false}});
  manager.mockResolvedValue({authorized:true,role,organisationId:org,supabase});
  return calls;
}

it('pages beyond 500 after excluding every existing enrolment in the selected academy',async()=>{
  const calls=setup();
  const response=await get('page=21');
  expect(response.status).toBe(200);
  const result=await response.json();
  expect(result.rows).toHaveLength(25);
  expect(result.rows[0].name).toBe('Physics 500');
  expect(result.more).toBe(true);
  const query=calls[1].searchParams;
  expect(query.get('order')).toBe('name.asc,id.asc');
  expect(query.get('status')).toBe('in.(active,published)');
  expect(query.get('organisation_id')).toBe('eq.'+org);
  expect(query.get('existing.student_id')).toBe('eq.'+id);
  expect(query.get('existing.organisation_id')).toBe('eq.'+org);
  expect(query.get('existing')).toBe('is.null');
  expect(query.has('existing.status')).toBe(false);
  expect(await (await get('page=22')).json()).toEqual({rows:[{id:'525',name:'Physics 525',term:'A'}],more:false});
});
it('quotes punctuation inside class and batch search filters',async()=>{
  const calls=setup();
  await get('search='+encodeURIComponent('A",B'));
  expect(calls[1].searchParams.get('or')).toBe('(name.ilike."%A\\",B%",term.ilike."%A\\",B%")');
});
it.each(['page=0','page=-1','page=2.5','organisation_id=other'])('rejects %s',async query=>{
  const calls=setup();
  expect((await get(query)).status).toBe(400);
  expect(calls).toHaveLength(1);
});
it.each([['finance_admin','active',403],['teacher','active',403],['admin','suspended',409]] as const)
('denies %s for a %s membership',async(role,status,expected)=>{
  const calls=setup(role,status);
  expect((await get('')).status).toBe(expected);
  expect(calls).toHaveLength(1);
});
