// Offline only. Requires PostgreSQL 17 binaries on PATH and pg 8 via NODE_PATH.
// Supply the private Project B migration CSV as the only argument.
import {execFileSync} from 'node:child_process';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {verify} from './verify-migrations.mjs';

const {Client}=createRequire(import.meta.url)('pg');
const source=await verify(await readFile(process.argv[2],'utf8'));
const dir=await mkdtemp('/tmp/mentora-pg-');
const data=dir+'/data';
const clients=[];
let started=false;
const run=(cmd,args)=>execFileSync(cmd,args,{env:{PATH:process.env.PATH,LANG:'C'},stdio:'pipe'});
const connect=async()=>{
  const client=new Client({host:dir,port:5432,database:'postgres',user:'postgres',ssl:false,
    connectionTimeoutMillis:5000,statement_timeout:15000});
  await client.connect();
  clients.push(client);
  return client;
};
try {
  assert.match(run('postgres',['--version']).toString(),/PostgreSQL\) 17\./);
  run('initdb',['-D',data,'-U','postgres','--auth-local=trust','--auth-host=reject','-E','UTF8','--locale=C']);
  run('pg_ctl',['-D',data,'-l',dir+'/log','-o',"-c listen_addresses='' -k "+dir,'-w','start']);
  started=true;
  const db=await connect();
  await db.query(await readFile(new URL('project-b-platform.sql',import.meta.url),'utf8'));
  for(const {sql} of source)await db.query(sql);
  const migrations=new URL('../supabase/migrations/',import.meta.url);
  for(const name of (await readdir(migrations)).filter(n=>/^2026122[67].*\.sql$/.test(n)).sort()){
    await db.query(await readFile(new URL(name,migrations),'utf8'));
  }
  const org=randomUUID(),owner=randomUUID(),teacher=randomUUID();
  await db.query("insert into auth.users(id,email,email_confirmed_at) select id,id::text||'@example.invalid',now() from unnest($1::uuid[]) id",[[owner,teacher]]);
  await db.query("insert into organisations(id,name,slug) values($1,'Synthetic','only-local')",[org]);
  await db.query("insert into memberships(organisation_id,user_id,role) values($1,$2,'admin'),($1,$3,'teacher')",[org,owner,teacher]);
  async function login(client){
    await client.query("select set_config('request.jwt.claim.sub',$1,false)",[owner]);
    await client.query('set role authenticated');
  }
  await login(db);
  const course=async name=>(await db.query("select mentora_create_class_simple($1,$2,'Physics') id",[org,name])).rows[0].id;
  const a=await course('A'), b=await course('B'), c=await course('C');
  const assign='insert into class_teachers(organisation_id,class_id,teacher_id) values($1,$2,$3)';
  for(const id of [a,b])await db.query(assign,[org,id,teacher]);
  const workers=await Promise.all(Array.from({length:8},connect));
  await Promise.all(workers.map(login));
  assert.equal(new Set(workers.map(w=>w.processID)).size,8);
  const insert=`insert into sessions(organisation_id,class_id,starts_at,ends_at)
    values($1,$2,$3::timestamptz,$3::timestamptz+interval '1 hour')`;
  const slot=n=>new Date(Date.now()+86400000+n*7200000);
  const conflict=err=>{assert.equal(err.code,'M3202');return false;};
  for(let round=0;round<20;round++){
    const start=slot(round);
    const results=await Promise.all(workers.map((w,i)=>
      w.query(insert,[org,round%2 && i%2 ? b : a,start]).then(()=>true,conflict)));
    assert.equal(results.filter(Boolean).length,1);
  }
  assert.equal((await db.query('select count(*)::int n from sessions where organisation_id=$1',[org])).rows[0].n,20);
  // Force a waiter to check the newly committed state after waiting for a lock.
  const [first,second]=workers;
  const time=slot(21);
  await first.query('begin');
  await first.query(insert,[org,c,time]);
  await first.query(insert,[org,a,time]);
  const pending=second.query(assign,[org,c,teacher]).then(()=>true,conflict);
  let blocked=false;
  for(let i=0;i<100&&!blocked;i++){
    blocked=(await db.query('select $1::int=any(pg_blocking_pids($2)) blocked',[first.processID,second.processID])).rows[0].blocked;
    if(!blocked)await new Promise(resolve=>setTimeout(resolve,10));
  }
  await first.query('commit');
  assert.equal(await pending,false);
  assert.ok(blocked);
  await second.query(insert,[org,b,new Date(time.getTime()+3600000)]);
  console.log('8 PostgreSQL connections, 20 winners, 140 conflicts, queued teacher assignment denied, adjacent lesson accepted');
} catch(error){
  console.error(error.code, error.message.slice(0,180),error.stack.split('\n').find(l=>l.includes('project-b-concurrency.mjs')));
  process.exitCode=1;
} finally {
  await Promise.allSettled(clients.map(c=>c.end()));
  if(started)run('pg_ctl',['-D',data,'-m','immediate','-w','stop']);
  await rm(dir,{recursive:true,force:true});
}
