import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';

test('both portal builds use the same inbox contract, controls and styling',async()=>{
  for(const path of ['components/Updates.tsx','components/Inbox.tsx','components/Inbox.module.css','lib/inbox.ts','lib/inbox.test.ts']){
    const read=app=>readFile(new URL('../'+app+'/src/'+path,import.meta.url),'utf8');
    assert.equal((await read('student')).replaceAll('studentFetch','managerFetch').replace('/api/student/','/api/manager/'),await read('manager'));
  }
});
