import {expect,it} from 'vitest';
import {operation,parameters,reply} from './inbox';

const send={action:'send',peer:'11111111-1111-4111-8111-111111111111',
  nonce:'22222222-2222-4222-8222-222222222222',body:' Question '};
it('binds retries to the original recipient and validated content',()=>{
  expect(parameters(operation.parse(send))).toEqual({p_action:'send',p_peer:send.peer,p_nonce:send.nonce,p_body:'Question',p_link:null});
  for(const patch of [{body:'  '},{body:'x'.repeat(2001)},{nonce:null},{role:'admin'},{p_org:send.peer}]){
    expect(operation.safeParse({...send,...patch}).success).toBe(false);
  }
});
it('rejects malformed or cached inbox data and hides database details',async()=>{
  expect(reply({},'42501').status).toBe(403);
  expect(reply({},'M4003').status).toBe(429);
  expect(reply({}).status).toBe(503);
  const empty={unread:0,total:0,messages:[],notices:[],contacts:[]};
  const response=reply({...empty,private:'hidden'});
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(await response.json()).toEqual(empty);
});
