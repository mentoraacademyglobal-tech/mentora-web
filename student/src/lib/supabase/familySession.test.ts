import {expect,it,vi} from 'vitest';
import {studentSession} from './server';

const db=vi.hoisted(()=>({
  auth:{getUser:async()=>({data:{user:{id:'viewer'}}})},
  from:vi.fn().mockReturnThis(),select:vi.fn().mockReturnThis(),
  eq:vi.fn().mockReturnThis(),in:vi.fn().mockReturnThis(),order:vi.fn()
}));
vi.mock('@supabase/ssr',()=>({createServerClient:()=>db}));
vi.mock('@/lib/env',()=>({env:{}}));
vi.mock('next/server',()=>({connection:async()=>{}}));
vi.mock('next/headers',()=>({cookies:async()=>({get:()=>undefined})}));

const row=(id:string,role:string)=>({organisation_id:id,role,organisations:{name:id,slug:id}});
it('keeps parent academies out of student choices and recognizes dual roles',async()=>{
  const data=[row('north','parent'),row('south','student'),row('south','parent')];
  db.order.mockResolvedValueOnce({data,count:data.length});
  const session=await studentSession();
  expect(db.in).toHaveBeenCalledWith('role',['student','parent']);
  expect(db.eq).toHaveBeenCalledWith('user_id','viewer');
  expect(db.eq).toHaveBeenCalledWith('status','active');
  expect(session.isParent).toBe(true);
  expect(session.academies.map(a=>a.id)).toEqual(['south']);
  expect(session.selected?.id).toBe('south');
});
it('never selects a student academy for a parent-only identity',async()=>{
  db.order.mockResolvedValueOnce({data:[row('north','parent')],count:1});
  const session=await studentSession();
  expect(session.isParent).toBe(true);
  expect(session.academies).toEqual([]);
  expect(session.selected).toBeUndefined();
});
