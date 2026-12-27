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
  manager.mockResolvedValue({role,authorized:true,organisationId:'selected',supabase:{from}});
  return {query,from};
}

it.each(['teacher','academic_admin','inventory_manager','content_manager'])(
  'does not load financial information for %s',async role=>{
    const {from}=setup(role);
    const response=await GET();
    expect(response.status).toBe(200);
    expect(from).not.toHaveBeenCalledWith('mm_invoices');
    const stats=await response.json();
    for(const key of ['approvedRevenue','pendingInvoices','recent','invoices'])expect(stats).not.toHaveProperty(key);
    if(role==='inventory_manager')expect(from).toHaveBeenCalledWith('mm_products');
    if(role==='teacher')expect(from).not.toHaveBeenCalledWith('mm_products');
  });

it('scopes every query and totals approved payments across capped pages',async()=>{
  const {query,from}=setup('finance_admin');
  query.limit.mockReturnValueOnce({...query,data:[{id:'one',amount:10.01}]});
  query.gt.mockReturnValueOnce({...query,data:[{id:'two',amount:20.02}]}).mockReturnValueOnce(query);
  const response=await GET();
  expect(await response.json()).toMatchObject({approvedRevenue:30.03,pendingInvoices:2});
  expect(query.eq.mock.calls.filter(([key])=>key==='organisation_id')).toEqual(
    Array(from.mock.calls.length).fill(['organisation_id','selected']));
  expect(query.gt.mock.calls).toEqual([['id','one'],['id','two']]);
  expect(query.eq.mock.calls.filter(([,v])=>v==='approved')).toHaveLength(3);
  expect(response.headers.get('Cache-Control')).toContain('no-store');
});
