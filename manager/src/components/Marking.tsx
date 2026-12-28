'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';
import styles from './Marking.module.css';

type Entry={
  id:string;student_id:string;name:string;revision:number;answer:string;
  submitted_at:string;state:'submitted'|'returned'|'marked';score:number|null;feedback:string|null;revision_feedback:string|null;
};
type Queue={title:string;total:number|null;closed:boolean;rows:Entry[]};
const endpoint='/api/manager/coursework';

function Review({assignment,row,total,closed}:{assignment:string;row:Entry;total:number|null;closed:boolean}){
  const [feedback,setFeedback]=useState('');
  const [score,setScore]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [saved,setSaved]=useState<Entry|null>(null);
  const current=saved??row;
  const graded=total!==null&&total>0;
  async function save(action:'return'|'mark'){
    if(!feedback.trim()){setError('Add feedback first.');return;}
    if(action==='mark'&&!window.confirm('Publish the final review? The student will no longer be able to revise.'))return;
    const points=action==='mark'&&graded?Number(score):null;
    setBusy(true);setError('');
    try{
      const res=await managerFetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({assignment,version:row.id,action,score:points,feedback})});
      const result=await res.json();
      if(!res.ok||!result.saved){setError(result.error||'Review was not saved.');return;}
      setSaved({...row,score:points,revision_feedback:current.state==='returned'?current.feedback:null,feedback:feedback.trim(),state:action==='mark'?'marked':'returned'});
      setFeedback('');setScore('');
    }catch{setError('Could not confirm the review. Reload before retrying.');}
    finally{setBusy(false);}
  }
  return <article className={styles.card}>
    <h2>{row.name||'Student'} · {row.student_id.slice(0,8)}</h2>
    <p>Version {row.revision} · {new Date(row.submitted_at).toLocaleString()}</p>
    <p className={styles.answer}>{row.answer}</p>
    <div role="status">{current.state==='marked'?'Final review published':current.state==='returned'?'Revision requested':'Awaiting review'}
      {current.score!==null&&<strong> · {current.score} / {total}</strong>}</div>
    {current.revision_feedback&&<p className={styles.answer}>Earlier revision request · {current.revision_feedback}</p>}
    {current.feedback&&<p className={styles.answer}>{current.feedback}</p>}
    {current.state!=='marked'&&<form onSubmit={e=>{e.preventDefault();void save('mark');}}>
      <label>Feedback
        <textarea rows={4} maxLength={4000} required value={feedback} disabled={busy}
          onChange={e=>setFeedback(e.target.value)}/>
      </label>
      {graded?<label>Final score out of {total}
        <input type="number" required min={0} max={total} step={1} value={score} disabled={busy}
          onChange={e=>setScore(e.target.value)}/>
      </label>:<p>Feedback only · No points assigned</p>}
      {error&&<p role="alert">{error}</p>}
      <div className={styles.actions}>
        {!closed&&current.state==='submitted'&&<button type="button" disabled={busy}
          className="btn btn-outline" onClick={()=>save('return')}>Return for revision</button>}
        <button type="submit" disabled={busy} className="btn btn-primary">Publish final review</button>
      </div>
    </form>}
  </article>;
}

export default function Marking({assignment}:{assignment:string}){
  const [page,setPage]=useState(0);
  const [reload,setReload]=useState(0);
  const [data,setData]=useState<Queue|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    async function fetchQueue(){
      try{
        const res=await managerFetch(endpoint+'?'+new URLSearchParams({assignment,page:String(page)}),{signal:controller.signal});
        const result=await res.json();
        if(controller.signal.aborted)return;
        if(res.ok)setData(result);
        else setError(result.error||'Unable to load work.');
      }catch{if(!controller.signal.aborted)setError('Could not load submissions.');}
    }
    void fetchQueue();
    return ()=>controller.abort();
  },[assignment,page,reload]);
  function show(next:number){
    setPage(next);setData(null);setError('');setReload(n=>n+1);
  }
  return <section className="page-content module-page">
    <Link href="/assessments">← Assessments</Link>
    <div className="page-heading"><div><p className="eyebrow">COURSEWORK</p>
      <h1>{data?.title||'Mark work'}</h1>
      <p className="subhead">Review the latest answer from each student. Feedback is visible as soon as you publish it.</p>
    </div></div>
    <div className={styles.actions}>
      <button className="btn btn-outline" onClick={()=>show(page)}>Reload submissions</button>
      {page>0&&<button className="btn btn-outline" onClick={()=>show(page-1)}>Previous</button>}
      {data&&data.rows.length>20&&<button className="btn btn-outline" onClick={()=>show(page+1)}>Next</button>}
    </div>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Loading submissions…</p>:
      !data.rows.length?<p>No submissions on this page.</p>:data.rows.slice(0,20).map(row=>
        <Review key={row.id} assignment={assignment} row={row} total={data.total} closed={data.closed}/>)}
  </section>;
}
