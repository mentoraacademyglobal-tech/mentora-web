import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {logoutManager} from './logout';
import {supabaseServer} from './supabase';
import {ACADEMY_COOKIE} from './academies';

const jar=vi.hoisted(()=>new Map<string,string>());
vi.mock('next/headers',()=>({cookies:async()=>({
  getAll:()=>Array.from(jar,([name,value])=>({name,value})),
  set:(key:string,value:string)=>value?jar.set(key,value):jar.delete(key),
  delete:(key:string)=>jar.delete(key)
})}));
const send=vi.fn<typeof fetch>();
beforeEach(async()=>{
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://fixture.invalid');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','fixture-key');
  vi.stubGlobal('fetch',send);
  jar.set(ACADEMY_COOKIE,'selected');
  send.mockResolvedValueOnce(Response.json({access_token:'test-only',refresh_token:'mock',
    expires_in:3600,token_type:'bearer',user:{id:'manager'}}));
  const client=await supabaseServer();
  const {error}=await client.auth.signInWithPassword({email:'staff@example.invalid',password:'fixture'});
  expect(error).toBeNull();
  expect(jar.size).toBeGreaterThan(1);
  send.mockClear();
});
afterEach(()=>{jar.clear();send.mockReset();vi.unstubAllEnvs();vi.unstubAllGlobals();});

it('waits for global Auth logout and removes session and academy cookies',async()=>{
  let finish!:(r:Response)=>void;
  send.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  const pending=logoutManager();
  await vi.waitFor(()=>expect(send).toHaveBeenCalledOnce());
  const [url,init]=send.mock.calls[0];
  expect(String(url)).toBe('https://fixture.invalid/auth/v1/logout?scope=global');
  expect(init?.method).toBe('POST');
  expect(new Headers(init?.headers).get('authorization')).toBe('Bearer test-only');
  expect(jar.size).toBeGreaterThan(1);
  finish(new Response(null,{status:204}));
  expect(await pending).toBe(true);
  expect(jar.size).toBe(0);
});
it.each([400,401,403,404])('keeps logout retryable on unconfirmed %i',async status=>{
  send.mockResolvedValueOnce(Response.json({message:'gateway rejection'},{status}));
  expect(await logoutManager()).toBe(false);
  expect(jar.size).toBeGreaterThan(1);
});
it('allows cleanup when Auth confirms the session no longer exists',async()=>{
  send.mockResolvedValueOnce(Response.json({error_code:'session_not_found'},{status:403}));
  expect(await logoutManager()).toBe(true);
  expect(jar.size).toBe(0);
});
