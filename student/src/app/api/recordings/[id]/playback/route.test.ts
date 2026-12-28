import {expect,it,vi} from 'vitest';
import {GET} from './route';
import {POST} from '../progress/route';

const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase/server',()=>({
  createClient:async()=>({rpc}), studentSession:async()=>({selected:{id:'school'}})
}));
const params=Promise.resolve({id:'11111111-1111-4111-8111-111111111111'});
const request=new Request('https://example.invalid',{headers:{'x-mentora-student-academy':'school'}});
it('requires a matching academy before reading or saving',async()=>{
  rpc.mockClear();
  expect((await GET(new Request(request.url),{params})).status).toBe(403);
  expect((await POST(new Request(request.url,{method:'POST',headers:{'x-mentora-student-academy':'old'},
    body:JSON.stringify({seconds:10})}),{params})).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it('returns only authorized playback fields with caching disabled',async()=>{
  rpc.mockResolvedValueOnce({data:{video_id:'test-id-001',resume_at:12,internal:true}});
  const res=await GET(request,{params});
  expect(res.headers.get('cache-control')).toContain('no-store');
  expect(await res.json()).toEqual({video_id:'test-id-001',resume_at:12});
});
it('hides denied and malformed sources',async()=>{
  rpc.mockResolvedValueOnce({error:{code:'P0001',message:'private'}}).mockResolvedValueOnce({data:{video_id:'bad'}});
  const res=await GET(request,{params});
  expect(res.status).toBe(403);
  expect(await res.text()).not.toContain('private');
  expect((await GET(request,{params})).status).toBe(503);
});
