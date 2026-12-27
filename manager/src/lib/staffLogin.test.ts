import { expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signInStaff } from './staffLogin';
import { STAFF_ROLES } from './permissions';

function setup() {
  const query = {
    select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(),
    in:vi.fn().mockReturnThis(), limit:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValue({data:{organisation_id:'academy'}})
  };
  const client = {
    auth:{
      signInWithPassword:vi.fn().mockResolvedValue({data:{user:{id:'staff'}}}),
      signOut:vi.fn().mockResolvedValue({error:null})
    },
    rpc:vi.fn().mockResolvedValue({error:null}), from:vi.fn(()=>query)
  };
  return {client,query,login:()=>signInStaff(client as unknown as SupabaseClient,'staff@example.invalid','fixture')};
}
it('checks the signed-in identity for active staff access after invitation acceptance',async()=>{
  const {client,query,login}=setup();
  expect(await login()).toBeNull();
  expect(client.rpc).toHaveBeenCalledWith('mm_accept_staff_invitations');
  expect(query.eq.mock.calls).toEqual([['user_id','staff'],['status','active']]);
  expect(query.in).toHaveBeenCalledWith('role',STAFF_ROLES);
  expect(client.auth.signOut).not.toHaveBeenCalled();
});
it.each(['invitation','network','membership','absent'])('ends only the new local session on %s failure',async mode=>{
  const {client,query,login}=setup();
  if(mode==='invitation')client.rpc.mockResolvedValue({error:'private'});
  if(mode==='network')client.rpc.mockRejectedValue(new Error('private'));
  if(mode==='membership')query.maybeSingle.mockResolvedValue({error:'private'});
  if(mode==='absent')query.maybeSingle.mockResolvedValue({data:null});
  const failure=await login();
  expect(failure).toBeTruthy();
  expect(failure).not.toContain('private');
  expect(client.auth.signOut).toHaveBeenCalledWith({scope:'local'});
});
it('does not accept invitations or expose provider errors on failed authentication',async()=>{
  const {client,login}=setup();
  client.auth.signInWithPassword.mockResolvedValue({error:new Error('private')});
  expect(await login()).not.toContain('private');
  expect(client.rpc).not.toHaveBeenCalled();
  expect(client.auth.signOut).not.toHaveBeenCalled();
});
