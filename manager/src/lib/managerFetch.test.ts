import {afterEach,expect,it,vi} from 'vitest';
import {managerFetch} from './managerFetch';

afterEach(()=>vi.unstubAllGlobals());

it('sends the displayed academy with writes and preserves request data',async()=>{
  const fetch=vi.fn();
  vi.stubGlobal('fetch',fetch);
  vi.stubGlobal('document',{querySelector:()=>({dataset:{managerAcademy:'first'}})});
  await managerFetch('/api/manager/admins',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const request=fetch.mock.calls[0][1];
  expect(request.headers.get('x-mentora-academy')).toBe('first');
  expect(request.headers.get('content-type')).toBe('application/json');
  expect(request).toMatchObject({cache:'no-store',method:'POST',body:'{}'});
});

it('refuses a request without a displayed academy',()=>{
  const fetch=vi.fn();
  vi.stubGlobal('fetch',fetch);
  vi.stubGlobal('document',{querySelector:()=>null});
  expect(()=>managerFetch('/api/manager/admins')).toThrow('Choose an academy');
  expect(fetch).not.toHaveBeenCalled();
});
