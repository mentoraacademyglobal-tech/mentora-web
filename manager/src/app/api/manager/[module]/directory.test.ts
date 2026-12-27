import { PATCH } from './[id]/route';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET, POST } from './route';
import { STAFF_ROLES } from '@/lib/permissions';
import { moduleBySlug } from '@/lib/modules';

const requireManager = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ requireManager }));
vi.mock('@/lib/demo', () => ({ demoMode: false }));

function setup(role:string) {
  const query={
    select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(),
    order:vi.fn().mockReturnThis(), in:vi.fn().mockReturnThis(), or:vi.fn().mockReturnThis(),
    range:vi.fn().mockResolvedValue({data:[{id:'membership',user_id:'member',
      role:'teacher',status:'suspended',profiles:{full_name:'Example'}}],count:1})
  };
  const db={from:vi.fn(()=>query),rpc:vi.fn().mockResolvedValue({data:{action:'assigned'}})};
  requireManager.mockResolvedValue({authorized:true,organisationId:'academy',role,supabase:db});
  return {db,query};
}
function get(module:string,status:string){
  return GET(new NextRequest('https://example.invalid/?search=Example&status='+status),
    {params:Promise.resolve({module})});
}
function invite(role:string){
  return POST(new NextRequest('https://example.invalid/',{method:'POST',
    body:JSON.stringify({email:'person@example.invalid',full_name:'Example',role})}),
    {params:Promise.resolve({module:'admins'})});
}

it.each(['students','admins','tutors','roles'])('supports scoped membership states for %s',async module=>{
  const {query}=setup('admin');
  expect(moduleBySlug[module].columns.some(c=>c.key==='status')).toBe(true);
  for(const status of ['active','suspended','archived']){
    const response=await get(module,status);
    expect(response.status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith('organisation_id','academy');
    expect(query.eq).toHaveBeenCalledWith('status',status);
  }
});

it('retains distinct membership and user IDs and combines staff search with status',async()=>{
  const {query}=setup('admin');
  const result=await get('admins','suspended');
  expect(query.in).toHaveBeenCalledWith('role',STAFF_ROLES);
  expect(query.select).toHaveBeenCalledWith(expect.stringContaining('role,status,'),{count:'exact'});
  expect(query.or).toHaveBeenCalledWith(expect.stringContaining('Example'),{referencedTable:'profiles'});
  expect(result.headers.get('Cache-Control')).toContain('no-store');
  expect((await result.json()).rows[0]).toMatchObject({id:'member',membership_id:'membership',status:'suspended'});
});

it('rejects unrelated module states before querying the directory',async()=>{
  const {db}=setup('admin');
  expect((await get('students','published')).status).toBe(400);
  expect(db.from).not.toHaveBeenCalled();
});

it('allows staff directory reads but denies staff assignment for a manager',async()=>{
  const {db,query}=setup('admin');
  expect((await get('admins','all')).status).toBe(200);
  expect(query.eq).not.toHaveBeenCalledWith('status','all');
  expect((await invite('teacher')).status).toBe(403);
  expect(db.rpc).not.toHaveBeenCalled();
});

it('requires an explicit staff role and uses the signed-in academy',async()=>{
  const {db}=setup('super_admin');
  for(const role of ['','parent','student'])expect((await invite(role)).status).toBe(400);
  expect(db.rpc).not.toHaveBeenCalled();
  expect((await invite('teacher')).status).toBe(201);
  expect(db.rpc).toHaveBeenCalledWith('mm_invite_staff',expect.objectContaining({p_org:'academy',p_role:'teacher',p_preserve_memberships:true}));
});

it.each([['M2001',409],['M2002',409],['M2003',409],['PGRST202',503],['42501',403]] as const)(
  'fails closed on %s for both staff write routes',async(code,status)=>{
    const {db}=setup('super_admin');
    db.rpc.mockResolvedValue({error:{code,message:'private database detail'}});
    const id='10000000-0000-4000-8000-000000000001';
    const edit=await PATCH(new NextRequest('https://example.invalid/',{
      method:'PATCH',body:JSON.stringify({role:'teacher'})
    }),{params:Promise.resolve({module:'admins',id})});
    for(const response of [edit,await invite('teacher')]){
      expect(response.status).toBe(status);
      expect((await response.json()).error).not.toContain('private database detail');
    }
    expect(db.rpc).toHaveBeenCalledTimes(2);
    expect(db.rpc).toHaveBeenCalledWith('mm_update_staff_role',{
      p_user_id:id,p_org:'academy',p_role:'teacher',p_preserve_memberships:true
    });
    expect(db.rpc).toHaveBeenCalledWith('mm_invite_staff',expect.objectContaining({p_preserve_memberships:true}));
  });
