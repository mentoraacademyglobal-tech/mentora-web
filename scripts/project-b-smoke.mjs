// Opt-in. Never run against a different project or send a key to local portals.
import assert from 'node:assert/strict';
import test from 'node:test';

const project = 'https://xqdnmvnzrgawadooshhl.supabase.co';
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (process.env.NEXT_PUBLIC_SUPABASE_URL !== project || !key?.startsWith('sb_publishable_')) {
  throw new Error('Project B URL and publishable key required');
}
if (process.env.NEXT_PUBLIC_MENTORA_DEMO === '1') throw new Error('Disable demo mode');

function request(url, options = {}) {
  return fetch(url, { ...options, redirect: 'manual', signal: AbortSignal.timeout(15000) });
}
const local = (port, path) => request('http://127.0.0.1:' + port + path);

test('Project B Auth accepts the publishable key', async () => {
  const r = await request(project + '/auth/v1/settings', { headers: { apikey: key } });
  assert.equal(r.status, 200);
  assert.equal(typeof (await r.json()).disable_signup, 'boolean');
});

test('Project B denies signed-out portal access', async () => {
  const r = await request(project + '/rest/v1/rpc/mm_portal_access', {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).code, '42501');
});

test('Project B anonymous bucket listing omits Manager media', async () => {
  const r = await request(project + '/storage/v1/bucket', { headers: { apikey: key } });
  assert.equal(r.status, 200);
  const buckets = await r.json();
  assert.ok(Array.isArray(buckets));
  assert.ok(!buckets.some(b => b.id === 'mentora-manager-media' || b.name === 'mentora-manager-media'));
});

for (const [port, name] of [[3000, 'Manager'], [3001, 'Student']]) {
  test(name + ' login renders', async () => {
    const r = await local(port, '/login');
    assert.equal(r.status, 200);
    assert.ok((await r.text()).includes('Welcome back'));
  });
}
test('Manager dashboard redirects to login, including streamed redirects', async () => {
  const r = await local(3000, '/dashboard');
  if (r.status === 307) return assert.equal(r.headers.get('location'), '/login');
  assert.equal(r.status, 200);
  assert.ok((await r.text()).includes('NEXT_REDIRECT;replace;/login;307;'));
});
for (const page of ['dashboard', 'messages', 'profile', 'assessments']) {
  test('Student login preserves return path for ' + page, async () => {
    const r = await local(3001, '/' + page);
    assert.equal(r.status, 307);
    assert.equal(r.headers.get('location'), '/login?next=%2F' + page);
  });
}

for (const [rpc, args] of [
  ['mm_update_staff_role',{p_user_id:null,p_role:null,p_org:null}],
  ['mm_invite_staff',{p_email:null,p_role:null,p_name:null,p_org:null}],
  ['mm_accept_staff_invitations',{}]
]) {
  const variants=rpc==='mm_accept_staff_invitations'?[args]:[args,{...args,p_preserve_memberships:true}];
  for(const body of variants) test('Project B denies anonymous '+rpc+' with '+Object.keys(body).length+' arguments', async()=>{
    const response=await request(project+'/rest/v1/rpc/'+rpc,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    assert.equal(response.status,401);
    const error=await response.json();
    assert.equal(error.code,'42501');
    assert.match(error.message,new RegExp('permission denied for function '+rpc));
  });
}

const fixtureId='11111111-1111-4111-8111-111111111111';
for (const [method,path,body] of [
  ['POST','attendance/register',{session:fixtureId,student:fixtureId,mark:'present'}],
  ['POST','enrollments',{student_id:fixtureId,class_id:fixtureId}],
  ['PATCH','enrollments/'+fixtureId,{status:'active'}],
  ['POST','student-workspace/'+fixtureId,{action:'enroll',class_id:fixtureId}],
  ['POST','student-workspace/'+fixtureId,{action:'set_status',enrolment_id:fixtureId,status:'active'}]
]) {
  test('Signed-out Manager denies '+method+' '+(body.action || path),async()=>{
    const response=await request('http://127.0.0.1:3000/api/manager/'+path,{
      method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    assert.equal(response.status,403);
  });
}

test('Signed-out Manager denies attendance reports', async()=>{
  const response=await local(3000,'/api/manager/attendance/report?from=2026-01-01&to=2026-01-31');
  assert.equal(response.status,403);
});

for (const [rpc,body] of [
  ['mm_guardian_progress',{p_link:fixtureId}],
  ['mm_guardian_access',{p_org:fixtureId,p_learner:fixtureId}],
  ['mentora_learner_recording',{rid:fixtureId}],
  ['get_recording_playback',{p_recording:fixtureId}],
  ['save_recording_progress',{p_recording:fixtureId,p_seconds:1,p_completed:false}],
  ['mm_coursework',{p_org:fixtureId,p_assignment:fixtureId,p_action:'mine'}],
  ['mm_session_attendance',{p_org:fixtureId}],
  ['mm_attendance_report',{p_org:fixtureId,p_from:'2026-01-01',p_to:'2026-01-01'}]
]) {
  test('Project B denies anonymous '+rpc,async()=>{
    const response=await request(project+'/rest/v1/rpc/'+rpc,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body)
    });
    assert.equal(response.status,401);
    const error=await response.json();
    assert.equal(error.code,'42501');
    assert.match(error.message,new RegExp('permission denied for function '+rpc));
  });
}

test('Project B blocks signed-out coursework reads', async()=>{
  const response=await request(project+'/rest/v1/mm_assessments?select=id&limit=1',{
    headers:{apikey:key}
  });
  assert.equal(response.status,401);
  assert.equal((await response.json()).code,'42501');
});

for(const [port,portal,status] of [[3000,'manager',403],[3001,'student',401]]){
  test("Signed-out "+portal+" denies inbox access",async()=>{
    const response=await request("http://127.0.0.1:"+port+"/api/"+portal+"/inbox",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"list",page:0})
    });
    assert.equal(response.status,status);
  });
  for(const method of ['GET','POST']){
    test('Signed-out '+portal+' denies coursework '+method,async()=>{
      const response=await request('http://127.0.0.1:'+port+'/api/'+portal+'/coursework?assignment='+fixtureId,{
        method,headers:{'Content-Type':'application/json'},body:method==='POST'?'{}':undefined
      });
      assert.equal(response.status,status);
    });
  }
}

test('Project B denies anonymous access to coursework versions', async()=>{
  const response=await request(project+'/rest/v1/mm_coursework_versions?select=id&limit=1',{
    headers:{apikey:key}
  });
  assert.equal(response.status,401);
  assert.equal((await response.json()).code,'42501');
});

for (const action of ['playback','progress']) {
  test('Signed-out Student denies recording '+action,async()=>{
    const response=await request('http://127.0.0.1:3001/api/recordings/'+fixtureId+'/'+action,
      action==='progress'?{method:'POST',headers:{'Content-Type':'application/json'},body:'{"seconds":12}'}:{});
    assert.equal(response.status,401);
  });
}

test('Signed-out family report redirects to login',async()=>{
  const response=await local(3001,'/family?link='+fixtureId);
  assert.equal(response.status,307);
  assert.equal(new URL(response.headers.get('location'),'http://127.0.0.1:3001').pathname,'/login');
});

for(const [port,portal,status,paths] of [
  [3000,'manager',403,['discussion','updates']],
  [3001,'student',401,['forum/threads','forum/'+fixtureId+'/reply','forum/'+fixtureId+'/report','updates']]
]){
  for(const path of paths)test('Signed-out '+portal+' denies '+path,async()=>{
    const response=await request('http://127.0.0.1:'+port+'/api/'+portal+'/'+path,{
      method:'POST',headers:{'Content-Type':'application/json'},body:'{}'
    });
    assert.equal(response.status,status);
  });
}
for(const rpc of ['mm_discussion','mm_updates','mm_payment_summary']){
  test('Project B denies anonymous '+rpc,async()=>{
    const response=await request(project+'/rest/v1/rpc/'+rpc,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
      body:JSON.stringify({p_org:fixtureId,...(rpc==='mm_payment_summary'?{}:{p_role:'student'}),...(rpc==='mm_discussion'?{p_action:'list'}:{})})
    });
    assert.equal(response.status,401);
    assert.equal((await response.json()).code,'42501');
  });
}

for (const endpoint of [fixtureId+'/begin','submit']) {
  test('Signed-out Student denies exam '+endpoint,async()=>{
    const response=await request('http://127.0.0.1:3001/api/student/exams/'+endpoint,{
      method:'POST',headers:{'Content-Type':'application/json'},body:'{}'
    });
    assert.equal(response.status,401);
  });
}
for(const [rpc,args] of [
  ['mm_begin_exam',{p_exam:fixtureId}],
  ['mm_finish_exam',{p_attempt:fixtureId,p_answers:{}}]
]){
  test('Project B denies anonymous '+rpc,async()=>{
    const response=await request(project+'/rest/v1/rpc/'+rpc,{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(args)
    });
    assert.equal(response.status,401);
    assert.equal((await response.json()).code,'42501');
  });
}
