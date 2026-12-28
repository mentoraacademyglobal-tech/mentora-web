import { createClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import { academyFetch } from '@/lib/supabase/academyFetch';
import { getMyProgress, listRecentPublished } from './queries';
vi.mock('server-only',()=>({}));

const academy='11111111-1111-4111-8111-111111111111';
const origin='https://example.invalid';
function fixture(fail=false){
  const urls:URL[]=[];
  const send:typeof fetch=async input=>{
    const url=new URL((input as Request).url);
    urls.push(url);
    const rows:Record<string,unknown[]> = {
      recordings:['course','pass','expired','staff'].map(id=>({id,class_id:id})),
      enrolments:[{id:'e',class_id:'course'}],
      mm_recording_entitlements:[{id:'p',recording_id:'pass',expires_at:null},
        {id:'x',recording_id:'expired',expires_at:'2020-01-01T00:00:00Z'}],
      recording_progress:[{id:'course',completed:true},{id:'pass',completed:false}],
    };
    const data=rows[url.pathname.split('/').pop()!];
    const offset=Number(url.searchParams.get('offset'));
    return Response.json(data.slice(offset,offset+1),{status:fail?403:200,
      headers:{'content-range':offset+'-'+offset+'/'+data.length}});
  };
  return {urls,db:createClient(origin,'test',{global:{fetch:academyFetch(origin,academy,send)}})};
}
it('pages through student classes, passes and bookmarks in the selected academy',async()=>{
  const {db,urls}=fixture();
  expect((await listRecentPublished(db,'learner'))?.map(x=>x.id)).toEqual(['course','pass']);
  expect((await listRecentPublished(db,'learner',false))?.map(x=>x.id)).toEqual(['course']);
  expect((await getMyProgress(db,'learner'))?.get('pass')?.completed).toBe(false);
  for(const url of urls){
    expect(url.searchParams.get('organisation_id')).toBe('eq.'+academy);
    if(url.pathname.endsWith('/recording_progress'))expect(url.searchParams.get('user_id')).toBe('eq.learner');
    if(url.pathname.endsWith('/mm_recording_entitlements'))expect(url.searchParams.get('revoked_at')).toBe('is.null');
  }
});
it('does not report zero progress or empty lessons on database failure',async()=>{
  const {db}=fixture(true);
  expect(await getMyProgress(db,'learner')).toBeNull();
  expect(await listRecentPublished(db,'learner')).toBeNull();
});
