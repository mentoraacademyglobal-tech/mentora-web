import {NextRequest} from 'next/server';
import {it,expect,vi,beforeEach} from 'vitest';
import {GET,POST} from '@/app/api/manager/attendance/register/route';
import {classConflict} from './classIntegrity';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const org='11111111-1111-4111-8111-111111111111';
const session='22222222-2222-4222-8222-222222222222';
const student='33333333-3333-4333-8333-333333333333';
const body={session,student,mark:'present'};
const rpc=vi.fn();
const post=(data:object)=>POST(new NextRequest('https://example.invalid/',{method:'POST',body:JSON.stringify(data)}));
beforeEach(()=>{
  rpc.mockReset().mockResolvedValue({data:[]});
  manager.mockResolvedValue({authorized:true,role:'teacher',organisationId:org,supabase:{rpc}});
});
it('uses the selected academy for lesson pages and corrections',async()=>{
  expect((await GET(new NextRequest('https://example.invalid/?page=2'))).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('mm_session_attendance',{p_org:org,p_page:2,p_session:null});
  expect((await post(body)).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('mm_session_attendance',{p_org:org,p_session:session,p_student:student,p_mark:'present'});
});
it('blocks injected academies, unknown marks and writes through GET',async()=>{
  expect((await post({...body,organisation_id:org})).status).toBe(400);
  expect((await post({...body,mark:'joined'})).status).toBe(400);
  expect((await GET(new NextRequest('https://example.invalid/?mark=present'))).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it('denies finance staff before querying the roster',async()=>{
  manager.mockResolvedValue({authorized:true,role:'finance_admin',organisationId:org,supabase:{rpc}});
  expect((await post(body)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it('keeps scope errors private',async()=>{
  rpc.mockResolvedValue({error:{code:'42501',message:'private'}});
  const response=await post(body);
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain('private');
});
it.each(['M3201','M3202','M3203'])('returns a conflict for %s',code=>{
  expect(classConflict(code)?.status).toBe(409);
});
