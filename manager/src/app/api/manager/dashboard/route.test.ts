import {expect,it,vi} from 'vitest';
import {GET} from './route';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));

function setup(role:string){
  const query={
    select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),
    order:vi.fn().mockReturnThis(),limit:vi.fn().mockReturnThis(),gt:vi.fn().mockReturnThis(),
    count:2,data:[] as {id:string;amount:number}[]
  };
  const from=vi.fn(()=>query);
  const rpc=vi.fn();
  manager.mockResolvedValue({role,authorized:true,organisationId:'selected',supabase:{from,rpc}});
  return {query,from,rpc};
}

it.each(['teacher','academic_admin','inventory_manager','content_manager'])(
  'does not load financial information for %s',async role=>{
    const {from,rpc}=setup(role);
    const response=await GET();
    expect(response.status).toBe(200);
    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalledWith('mm_invoices');
    const stats=await response.json();
    for(const key of ['payments','pendingInvoices','recent','invoices'])expect(stats).not.toHaveProperty(key);
    if(role==='inventory_manager')expect(from).toHaveBeenCalledWith('mm_products');
    if(role==='teacher')expect(from).not.toHaveBeenCalledWith('mm_products');
  });

it.each(['finance_admin','admin','super_admin'])('loads one selected academy snapshot for %s',async role=>{
  const {query,from,rpc}=setup(role);
  const payments={approved:'30.03',refunded:'1.20',recent:[],
    sources:{invoices:{pending:2,approved:'30.03',refunded:'1.20'}}};
  rpc.mockResolvedValue({data:payments});
  const response=await GET();
  expect(rpc).toHaveBeenCalledExactlyOnceWith('mm_payment_summary',{p_org:'selected'});
  expect(await response.json()).toMatchObject({payments,pendingInvoices:2});
  expect(query.eq.mock.calls.filter(([key])=>key==='organisation_id')).toEqual(
    Array(from.mock.calls.length).fill(['organisation_id','selected']));
  expect(response.headers.get('Cache-Control')).toContain('no-store');
});

it.each([{error:{message:'denied'}},{data:{approved:'NaN'}}])('does not substitute zero on a failed report',async result=>{
  setup('finance_admin').rpc.mockResolvedValue(result);
  expect((await GET()).status).toBe(503);
});
