import {expect,it,vi,beforeEach} from 'vitest';
import {POST} from './route';

const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase/server',()=>({
  studentSession:async()=>({selected:{id:'first'}}),
  createClient:async()=>({rpc})
}));
function heartbeat(academy='first'){
  return POST(new Request('https://fixture.invalid/api/student/presence',{
    method:'POST',headers:{'x-mentora-student-academy':academy},
    body:JSON.stringify({path:'/rewards?private=ignored',student_id:'other',organisation_id:'second'})
  }));
}
beforeEach(()=>rpc.mockReset());
it('uses session academy and omits query data and client identity',async()=>{
  rpc.mockResolvedValue({error:null});
  expect((await heartbeat()).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('mm_student_heartbeat',{p_academy:'first',p_path:'/rewards'});
});
it('rejects a stale tab before writing',async()=>{
  expect((await heartbeat('second')).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it.each([['42501',403],['PGRST202',503]] as const)('reports %s safely',async(code,status)=>{
  rpc.mockResolvedValue({error:{code,message:'private detail'}});
  const response=await heartbeat();
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain('private detail');
});
