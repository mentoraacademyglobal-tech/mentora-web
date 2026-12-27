import {it,expect,vi} from 'vitest';
import {NextRequest} from 'next/server';
import {GET,POST} from '@/app/api/manager/student-workspace/[id]/route';
import {PATCH} from '@/app/api/manager/[module]/[id]/route';
import {POST as action} from '@/app/api/manager/actions/route';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const id='11111111-1111-4111-8111-111111111111';
const params=Promise.resolve({id});
const request=(body:object={})=>new NextRequest('https://example.invalid/',{method:'POST',body:JSON.stringify(body)});
function setup(role:string){
  const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValue({data:{id}}),limit:vi.fn().mockResolvedValue({data:[]})};
  const db={from:vi.fn((table:string)=>{void table;return query;}),rpc:vi.fn().mockResolvedValue({data:{}})};
  manager.mockResolvedValue({authorized:true,role,organisationId:'school',supabase:db});
  return {db,query};
}

it.each([
  ['finance_admin',['mm_invoices']],
  ['teacher',['enrolments']],
  ['academic_admin',['enrolments','mm_report_cards']],
] as const)('limits %s student records to relevant read-only sections',async(role,tables)=>{
  const {db,query}=setup(role);
  const response=await GET(request(),{params});
  expect(await response.json()).toMatchObject({readOnly:true});
  expect(db.from.mock.calls.map(([table])=>table)).toEqual(['memberships','profiles',...tables]);
  expect(query.select).toHaveBeenCalledWith('id,full_name');
  expect(query.eq).toHaveBeenCalledWith('organisation_id','school');
  expect((await POST(request({action:'set_account_status',status:'active'}),{params})).status).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});

it.each(['inventory_manager','content_manager'])('rejects student records for %s',async role=>{
  const {db}=setup(role);
  expect((await GET(request(),{params})).status).toBe(403);
  expect(db.from).not.toHaveBeenCalled();
});

const order={params:Promise.resolve({id,module:'tute-orders'})};
it('separates inventory dispatch from finance approval',async()=>{
  const {db}=setup('inventory_manager');
  expect((await PATCH(request({status:'approved'}),order)).status).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
  expect((await PATCH(request({dispatch_status:'processing'}),order)).status).toBe(200);
  expect(db.rpc).toHaveBeenCalledWith('mm_fulfill_order',expect.anything());
});
it('refuses payment review outside the selected academy',async()=>{
  const {db,query}=setup('finance_admin');
  query.maybeSingle.mockResolvedValueOnce({data:null});
  expect((await PATCH(request({status:'approved'}),order)).status).toBe(404);
  expect(query.eq).toHaveBeenCalledWith('organisation_id','school');
  expect(db.rpc).not.toHaveBeenCalled();
  expect((await PATCH(request({status:'approved'}),order)).status).toBe(200);
});
it('reserves reward adjustments for administrators',async()=>{
  const {db}=setup('finance_admin');
  expect((await action(request({module:'points',action:'adjust',id,details:'10|Credit'}))).status).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});
