import {createClient} from '@supabase/supabase-js';
import {it,expect,vi} from 'vitest';
import {academyFetch} from './academyFetch';
import {chooseStudentAcademy,studentOptions} from '../academy';

const origin='https://example.invalid';
const first='11111111-1111-4111-8111-111111111111';
const second='22222222-2222-4222-8222-222222222222';
const item='33333333-3333-4333-8333-333333333333';
const options=studentOptions([first,second].map(id=>({organisation_id:id,organisations:{name:'School',slug:id}})));

it('requires an explicit choice for multiple active academies',()=>{
  expect(chooseStudentAcademy(options,'learner')).toBeUndefined();
  expect(chooseStudentAcademy(options,'learner','other:'+first)).toBeUndefined();
  expect(chooseStudentAcademy(options,'learner','learner:'+second)?.id).toBe(second);
});
it('will not substitute a different academy after suspension',()=>{
  expect(chooseStudentAcademy([options[0]],'learner','learner:'+second)).toBeUndefined();
  expect(chooseStudentAcademy([options[0]],'learner')?.id).toBe(first);
  expect(studentOptions([{organisation_id:first,organisations:null}])).toEqual([]);
});
function fixture(academy:string|null=first){
  const requests:Request[]=[];
  const send=vi.fn<typeof fetch>(async(input,init)=>{
    requests.push(new Request(input,init));
    return Response.json([]);
  });
  const client=createClient(origin,'fixture-key',{auth:{persistSession:false},global:{fetch:academyFetch(origin,academy,send)}});
  return {client,requests,send};
}

it('preserves Supabase authentication and narrows rather than replaces caller filters',async()=>{
  const {client,requests}=fixture();
  await client.from('classes').select('id').eq('organisation_id',second);
  expect(new URL(requests[0].url).searchParams.getAll('organisation_id')).toEqual(['eq.'+second,'eq.'+first]);
  expect(requests[0].headers.get('apikey')).toBe('fixture-key');
  await client.from('organisations').select('name');
  expect(new URL(requests[1].url).searchParams.get('id')).toBe('eq.'+first);
});

it('rejects cross-academy writes and scopes updates',async()=>{
  const {client,requests}=fixture();
  expect((await client.from('sessions').insert([{organisation_id:first},{organisation_id:second}])).status).toBe(403);
  expect((await client.from('sessions').update({organisation_id:second})).status).toBe(403);
  expect(requests).toHaveLength(0);
  const result=await client.from('sessions').update({title:'Example'}).eq('id',item);
  expect(result.error).toBeNull();
  expect(new URL(requests[0].url).searchParams.get('organisation_id')).toBe('eq.'+first);
  expect(await requests[0].json()).toEqual({title:'Example'});
});

it.each([
  ['mm_begin_exam','mm_exams',{p_exam:item}],
  ['mm_finish_exam','mm_exam_attempts',{p_attempt:item}],
  ['join_session','sessions',{p_session:item}],
  ['get_recording_playback','recordings',{p_recording:item}],
  ['save_recording_progress','recordings',{p_recording:item}],
  ['mm_create_purchase','mm_products',{p_item:item,p_type:'merchandise'}],
  ['mm_create_purchase','mm_video_catalog',{p_item:item,p_type:'video'}],
  ['mm_order_printed_tute','mm_tutes',{p_item:item}],
  ['mm_quote_tute','mm_tutes',{p_item:item}],
  ['mm_can_download_tute','mm_tutes',{p_tute:item}]
] as const)('checks academy ownership before calling %s',async(rpc,table,body)=>{
  const {client,requests,send}=fixture();
  expect((await client.rpc(rpc,body)).status).toBe(403);
  expect(requests).toHaveLength(1);
  const url=new URL(requests[0].url);
  expect(url.pathname).toBe('/rest/v1/'+table);
  expect(url.searchParams.get('organisation_id')).toBe('eq.'+first);
  expect(requests[0].headers.get('authorization')).toBe('Bearer fixture-key');
  send.mockResolvedValueOnce(Response.json([{id:item}]));
  expect((await client.rpc(rpc,body)).error).toBeNull();
  expect(new URL(requests[1].url).pathname).toBe('/rest/v1/rpc/'+rpc);
});
it('denies domain data with no selected academy while preserving the account access check',async()=>{
  const {client,requests}=fixture(null);
  expect((await client.from('memberships').select('id')).status).toBe(403);
  expect((await client.rpc('mm_begin_exam',{p_exam:item})).status).toBe(403);
  expect(requests).toHaveLength(0);
  expect((await client.rpc('mm_portal_access')).error).toBeNull();
});
it('only forwards heartbeats for the selected academy',async()=>{
  const {client,requests}=fixture();
  expect((await client.rpc('mm_student_heartbeat',{p_academy:second,p_path:'/'})).status).toBe(403);
  expect(requests).toHaveLength(0);
  expect((await client.rpc('mm_student_heartbeat',{p_academy:first,p_path:'/'})).error).toBeNull();
  expect(requests).toHaveLength(1);
});

it('only forwards learner coursework operations in the selected academy',async()=>{
  const {client,requests}=fixture();
  for(const p_action of ['mark','return','queue']){
    expect((await client.rpc('mm_coursework',{p_org:first,p_action})).status).toBe(403);
  }
  expect((await client.rpc('mm_coursework',{p_org:second,p_action:'mine'})).status).toBe(403);
  expect(requests).toHaveLength(0);
  for(const p_action of ['mine','submit']){
    expect((await client.rpc('mm_coursework',{p_org:first,p_action})).status).toBe(200);
  }
  expect(requests).toHaveLength(2);
});

it('limits the student inbox to the selected student role and academy',async()=>{
  const {client,requests}=fixture();
  const args={p_org:first,p_role:'student',p_link:null};
  for(const change of [{p_org:second},{p_role:'admin'},{p_link:item}]){
    expect((await client.rpc('mm_inbox',{...args,...change})).status).toBe(403);
  }
  expect(requests).toHaveLength(0);
  expect((await client.rpc('mm_inbox',args)).status).toBe(200);
});

it('restricts forum and notification RPCs to the displayed academy and learner role',async()=>{
  const {client,requests}=fixture();
  const args={p_org:first,p_role:'student'};
  for(const rpc of ['mm_discussion','mm_updates']){
    const input=rpc==='mm_updates'?{...args,p_link:null}:{...args,p_action:'report'};
    for(const change of [{p_org:second},{p_role:'teacher'},rpc==='mm_updates'?{p_link:item}:{p_action:'hide'}]){
      expect((await client.rpc(rpc,{...input,...change})).status).toBe(403);
    }
    expect((await client.rpc(rpc,input)).status).toBe(200);
  }
  expect(requests).toHaveLength(2);
});
