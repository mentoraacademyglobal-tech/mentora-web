import type {SupabaseClient} from '@supabase/supabase-js';
import {expect,it,vi} from 'vitest';
import {redeemInvite} from './invites';

it.each(['M3001','M3002'])('explains a rolled-back enrolment without exposing database details on %s',async code=>{
  const rpc=vi.fn().mockResolvedValue({error:{code,message:'private error'}});
  const result=await redeemInvite({rpc} as unknown as SupabaseClient,'  example  ');
  expect(rpc).toHaveBeenCalledWith('redeem_invite',{p_code:'example'});
  expect(result.error).toContain('did not use the invite code');
  expect(result.error).not.toContain('private error');
});
