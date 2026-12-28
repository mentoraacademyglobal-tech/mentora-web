import {NextRequest} from 'next/server';
import {beforeEach,expect,it,vi} from 'vitest';
import {GET,POST} from '@/app/api/student/coursework/route';
const {rpc,session}=vi.hoisted(()=>({rpc:vi.fn(),session:vi.fn()}));
vi.mock('@/lib/supabase/server',()=>({studentSession:session,createClient:async()=>({rpc})}));
const academy='11111111-1111-4111-8111-111111111111';
const assignment='22222222-2222-4222-8222-222222222222';
const version='33333333-3333-4333-8333-333333333333';
const fields={assignment,answer:'Answer',version:null};
const headers={'x-mentora-student-academy':academy};
const send=(body:object)=>POST(new NextRequest('https://example.invalid/',{method:'POST',headers,body:JSON.stringify(body)}));
beforeEach(()=>{
  session.mockResolvedValue({selected:{id:academy}});
  rpc.mockReset().mockResolvedValue({data:{rows:[]}});
});
it('binds history and revisions to the selected academy without accepting a student id',async()=>{
  const view=await GET(new NextRequest('https://example.invalid/?assignment='+assignment,{headers}));
  expect(view.headers.get('Cache-Control')).toContain('no-store');
  expect(rpc).toHaveBeenCalledWith('mm_coursework',{p_org:academy,p_assignment:assignment,p_action:'mine',p_page:0});
  for(const id of [null,version]){
    expect((await send({...fields,version:id})).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('mm_coursework',{p_org:academy,p_assignment:assignment,p_action:'submit',p_answer:'Answer',p_version:id});
  }
});
it.each([{answer:'  '},{student:academy},{action:'mark'},{score:10},{version:'bad'}])('rejects %j',async extra=>{
  expect((await send({...fields,...extra})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it('rejects oversized responses',async()=>{
  expect((await send({...fields,answer:'x'.repeat(12001)})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it('denies stale academy tabs',async()=>{
  session.mockResolvedValue({selected:{id:version}});
  expect((await send(fields)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it.each(['M4001','M4002'])('reports %s as a conflict',async code=>{
  rpc.mockResolvedValue({error:{code,message:'private'}});
  const response=await send(fields);
  expect(response.status).toBe(409);
  expect(await response.text()).not.toContain('private');
});
