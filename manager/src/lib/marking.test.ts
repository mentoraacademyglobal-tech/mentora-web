import {NextRequest} from 'next/server';
import {beforeEach,expect,it,vi} from 'vitest';
import {GET,POST} from '@/app/api/manager/coursework/route';
const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const org='11111111-1111-4111-8111-111111111111';
const assignment='22222222-2222-4222-8222-222222222222';
const version='33333333-3333-4333-8333-333333333333';
const mark={assignment,version,action:'mark',score:0,feedback:'Explain your reasoning'};
const rpc=vi.fn();
const send=(body:object)=>POST(new NextRequest('https://example.invalid/',{method:'POST',body:JSON.stringify(body)}));
beforeEach(()=>{
  rpc.mockReset().mockResolvedValue({data:{saved:true}});
  manager.mockResolvedValue({authorized:true,role:'teacher',organisationId:org,supabase:{rpc}});
});
it('binds the queue and review to the selected academy and exact response',async()=>{
  const response=await GET(new NextRequest('https://example.invalid/?assignment='+assignment+'&page=1'));
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(rpc).toHaveBeenCalledWith('mm_coursework',{p_org:org,p_assignment:assignment,p_action:'queue',p_page:1});
  expect((await send(mark)).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('mm_coursework',{p_org:org,p_assignment:assignment,p_version:version,p_action:'mark',p_score:0,p_feedback:mark.feedback});
  expect((await send({...mark,action:'return',score:null})).status).toBe(200);
});
it.each([{score:-1},{score:1.5},{feedback:' '},{action:'return'},{version:null},{student:org},{action:'submit'}])('rejects %j',async fields=>{
  expect((await send({...mark,...fields})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it('denies finance staff',async()=>{
  manager.mockResolvedValue({authorized:true,role:'finance_admin',organisationId:org,supabase:{rpc}});
  expect((await send(mark)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it.each([['M4001',409],['M4002',409],['22023',400],['42501',403]] as const)('handles %s without leaking SQL',async(code,status)=>{
  rpc.mockResolvedValue({error:{code,message:'private'}});
  const response=await send(mark);
  expect(response.status).toBe(status);
  expect(await response.text()).not.toContain('private');
});
