import {expect, it, vi} from 'vitest';
import {POST as begin} from './[id]/begin/route';
import {POST as finish} from './submit/route';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({rpc, auth: {getUser: async () => ({data: {user: {id:'student'}}})}}),
}));
const id = '11111111-1111-1111-1111-111111111111';
const attempt = '22222222-2222-2222-2222-222222222222';
const request = () => new Request('https://example.org', {
  method:'POST', body:JSON.stringify({attempt_id:attempt, answers:{[id]:'A'}}),
});
const start = () => begin(request(), {params:Promise.resolve({id})});

it('returns only public exam fields when starting or resuming an attempt', async () => {
  const question = {id, prompt:'Pick one', options:['A','B'], marks:1};
  const session = {attempt_id:attempt, exam_name:'Quiz', duration_minutes:10,
    started_at:'2026-01-01T10:00:00Z'};
  for (let i=0; i<2; i++) {
    rpc.mockResolvedValueOnce({data:{...session, snapshot:{}, questions:[{...question, answer:'A'}]}});
    const response = await start();
    expect(rpc).toHaveBeenLastCalledWith('mm_begin_exam', {p_exam:id});
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({...session, questions:[question]});
  }
});

it('keeps database diagnostics out of rejected exam responses', async () => {
  for (const send of [start, () => finish(request())]) {
    rpc.mockResolvedValueOnce({error:{message:'internal diagnostic'}});
    const response = await send();
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('internal diagnostic');
  }
});

it.each([{}, {score:0}, {score:0,total:1,submitted:false}, {score:null,total:1}])(
  'retains the draft on incomplete grade %j and accepts a confirmed zero on retry', async data => {
    rpc.mockResolvedValueOnce({data}).mockResolvedValueOnce({data:{score:0,total:1,submitted:true,answers:{}}});
    expect((await finish(request())).status).toBe(502);
    const retry = await finish(request());
    expect(rpc).toHaveBeenLastCalledWith('mm_finish_exam', {p_attempt:attempt,p_answers:{[id]:'A'}});
    expect(retry.headers.get('cache-control')).toBe('no-store');
    expect(await retry.json()).toEqual({score:0,total:1,submitted:true});
  });
