import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { requireManager } from './supabase';

const db = vi.hoisted(() => ({ auth: { getUser: vi.fn() }, from: vi.fn() }));
vi.mock('@supabase/ssr', () => ({ createServerClient: () => db }));
const session=vi.hoisted(()=>({cookie:'',rendered:null as string|null}));
vi.mock('next/headers', () => ({
  cookies: async () => ({get:()=>({value:session.cookie})}),
  headers: async () => ({get:()=>session.rendered})
}));

beforeEach(() => {
  session.cookie=''; session.rendered=null;
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'unused-in-mock');
  db.auth.getUser.mockResolvedValue({ data: { user: { id: 'staff' } } });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function memberships() {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnValue({order:vi.fn()}),
  };
  db.from.mockReturnValue(query);
  return {...query, result:query.order().order};
}

it('checks active staff memberships again after suspension and restoration', async () => {
  const query = memberships();
  const active = { count:1,data: [entry('academy','admin')] };
  query.result.mockResolvedValueOnce(active).mockResolvedValueOnce({data:[],count:0}).mockResolvedValueOnce(active);
  expect((await requireManager()).authorized).toBe(true);
  expect(await requireManager()).toMatchObject({authorized:false, organisationId:null, role:null});
  expect((await requireManager()).authorized).toBe(true);
  expect(query.eq.mock.calls).toEqual(Array(3).fill([['user_id','staff'], ['status','active']]).flat());
  expect(query.in).toHaveBeenCalledWith('role', expect.arrayContaining(['admin','teacher']));
  expect(query.in.mock.calls[0][1]).not.toContain('student');
  expect(query.in.mock.calls[0][1]).not.toContain('parent');
});

function entry(id:string,role:string){
  return {role,organisation_id:id,organisations:{name:'Example',slug:id}};
}

it('requires a choice across academies even when one role outranks another',async()=>{
  const query=memberships();
  query.result.mockResolvedValue({count:2,data:[entry('first','teacher'),entry('second','super_admin')]});
  expect(await requireManager()).toMatchObject({authorized:false,needsAcademy:true,role:null,organisationId:null});
  session.cookie='staff:first';
  expect(await requireManager()).toMatchObject({authorized:true,role:'teacher',organisationId:'first'});
  session.cookie='staff:second';
  expect(await requireManager()).toMatchObject({authorized:true,role:'super_admin',organisationId:'second'});
});

it('does not fall back to a different academy after suspension',async()=>{
  session.cookie='staff:first';
  memberships().result.mockResolvedValue({count:1,data:[entry('second','admin')]});
  expect(await requireManager()).toMatchObject({authorized:false,needsAcademy:true,organisationId:null});
});

it('discards another user’s selection and unrecognized memberships',async()=>{
  session.cookie='another:second';
  memberships().result.mockResolvedValue({count:4,data:[entry('first','teacher'),entry('second','admin'),
    entry('third','parent'),{role:'admin',organisation_id:'hidden',organisations:null}]});
  const auth=await requireManager();
  expect(auth.authorized).toBe(false);
  expect(auth.academies.map(a=>a.id)).toEqual(['first','second']);
});

it('rejects a stale tab after switching academies',async()=>{
  session.cookie='staff:second';
  session.rendered='first';
  memberships().result.mockResolvedValue({count:2,data:[entry('first','teacher'),entry('second','admin')]});
  expect(await requireManager()).toMatchObject({authorized:false,organisationId:null,role:null});
});

it('prioritizes roles only within the same academy',async()=>{
  memberships().result.mockResolvedValue({count:2,data:[entry('first','teacher'),entry('first','finance_admin')]});
  expect(await requireManager()).toMatchObject({authorized:true,role:'finance_admin',organisationId:'first'});
});

it('rejects a partial list instead of picking an arbitrary membership',async()=>{
  memberships().result.mockResolvedValue({count:2,data:[entry('first','admin')]});
  expect((await requireManager()).authorized).toBe(false);
});

it('does not query memberships after logout', async () => {
  db.auth.getUser.mockResolvedValue({data:{user:null}});
  expect(await requireManager()).toMatchObject({authorized:false,user:null});
  expect(db.from).not.toHaveBeenCalled();
});

it('denies an unavailable membership check and logs only the diagnostic code', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  memberships().result.mockResolvedValue({data:null,error:{code:'42501',message:'private diagnostic'}});
  expect((await requireManager()).authorized).toBe(false);
  expect(log.mock.calls).toEqual([['Manager role verification failed:', '42501']]);
});
