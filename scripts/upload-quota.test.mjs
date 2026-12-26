import assert from 'node:assert/strict';
import test from 'node:test';
import { guardedForm as student } from '../student/src/lib/uploadGuard.ts';
import { guardedForm as manager } from '../manager/src/lib/uploadGuard.ts';

function send(guard, id, rpc) {
  const body = new FormData();
  body.append('file', new Blob(['%PDF-']), 'example.pdf');
  const request = new Request('https://example.invalid', { method: 'POST', body });
  return guard(request, {rpc}, id, guard === student ? 5242880 : 10485760);
}

test('both independent portals honor one shared quota response sequence', async () => {
  const calls = [];
  const rpc = async name => {
    calls.push(name);
    return {data: calls.length <= 12};
  };
  const results = await Promise.all(Array.from({length:14}, (_, i) =>
    send(i % 2 ? student : manager, 'shared-test', rpc)));
  assert.deepEqual(calls, Array(14).fill('mm_take_upload_slot'));
  assert.equal(results.filter(result => result instanceof FormData).length, 12);
  for (const denied of results.slice(12)) {
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get('retry-after'), '60');
  }
});

for (const [portal, guard] of [['Student', student], ['Manager', manager]]) {
  test(portal + ' burst counters are per identity and reset after exactly 60 seconds', async t => {
    t.mock.timers.enable({apis:['Date'], now:100000});
    let calls = 0;
    const rpc = async () => { calls++; return {data:true}; };
    for (let i=0; i<12; i++) assert.ok(await send(guard, 'first', rpc) instanceof FormData);
    t.mock.timers.tick(59999);
    assert.equal((await send(guard, 'first', rpc)).status, 429);
    assert.equal(calls, 12);
    assert.ok(await send(guard, 'second', rpc) instanceof FormData);
    t.mock.timers.tick(1);
    assert.ok(await send(guard, 'first', rpc) instanceof FormData);
    assert.equal(calls, 14);
  });
}
