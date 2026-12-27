import {NextRequest} from 'next/server';
import {it,expect,vi,beforeEach} from 'vitest';
import {GET} from '@/app/api/manager/attendance/report/route';
import {attendanceRate} from './attendanceRate';

const manager=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase',()=>({requireManager:manager}));
vi.mock('@/lib/demo',()=>({demoMode:false}));
const org='11111111-1111-4111-8111-111111111111';
const rpc=vi.fn();
const get=(query:string)=>GET(new NextRequest('https://example.invalid/?'+query));
const dates='from=2024-01-01&to=2024-12-31';
beforeEach(()=>{
  rpc.mockReset().mockResolvedValue({data:{rows:[]}});
  manager.mockResolvedValue({authorized:true,role:'teacher',organisationId:org,supabase:{rpc}});
});
it('uses the current academy and accepts an inclusive leap year',async()=>{
  const response=await get(dates+'&page=1&search=Batch+A');
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toContain('no-store');
  expect(rpc).toHaveBeenCalledWith('mm_attendance_report',{
    p_org:org,p_from:'2024-01-01',p_to:'2024-12-31',p_page:1,p_search:'Batch A'
  });
});
it.each([dates+'&p_org=x',dates+'&page=-1',dates+'&page=1.1','from=2024-02-31&to=2024-03-01',
  'from=2024-01-01&to=2025-01-01','from=2024-02-01&to=2024-01-01'])('rejects invalid filters %s',async query=>{
  expect((await get(query)).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it('blocks finance access before calling the report',async()=>{
  manager.mockResolvedValue({authorized:true,role:'finance_admin',organisationId:org,supabase:{rpc}});
  expect((await get(dates)).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it('hides database errors',async()=>{
  rpc.mockResolvedValue({error:{code:'42501',message:'private'}});
  const response=await get(dates);
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain('private');
});
it('counts late attendance and excludes excused marks',()=>{
  expect(attendanceRate({present:1,late:1,absent:1,excused:2})).toBe('66.7%');
  expect(attendanceRate({present:0,late:0,absent:0,excused:2})).toBe('No eligible marks');
  expect(attendanceRate({present:0,late:0,absent:2,excused:0})).toBe('0.0%');
});
