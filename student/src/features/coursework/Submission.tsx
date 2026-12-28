'use client';
import {useState} from 'react';

type Revision={
  id:string;revision:number;state:'submitted'|'returned'|'marked';answer:string;
  score:number|null;feedback:string|null;revision_feedback:string|null;submitted_at:string;
};
type History={rows:Revision[];closed:boolean;total:number|null};
const endpoint='/api/student/coursework';

export default function Submission({assignment,academy}:{assignment:string;academy:string}){
  const [open,setOpen]=useState(false);
  const [history,setHistory]=useState<History|null>(null);
  const [page,setPage]=useState(0);
  const [answer,setAnswer]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const latest=history?.rows[0];
  async function request(next:number,submit=false){
    setBusy(true);
    setError('');
    setNotice('');
    try{
      const url=submit?endpoint:endpoint+'?'+new URLSearchParams({assignment,page:String(next)});
      const res=await fetch(url,{
        method:submit?'POST':'GET',cache:'no-store',redirect:'error',
        headers:{'x-mentora-student-academy':academy,'Content-Type':'application/json'},
        body:submit?JSON.stringify({assignment,version:latest?.id??null,answer}):undefined
      });
      const data=await res.json();
      if(!res.ok){setError(data.error||'Unable to load this submission.');return;}
      setHistory(data);
      setPage(next);
      if(!next)setAnswer(data.rows[0]?.answer??'');
      if(submit)setNotice('Version '+data.rows[0].revision+' submitted.');
    }catch{setError('Could not reach your academy. Check your session and retry.');}
    finally{setBusy(false);}
  }
  return <div className="mt-4">
    <button type="button" className="student-action student-action-secondary" aria-expanded={open}
      disabled={busy} onClick={()=>{setOpen(!open);if(!open&&!history)void request(0);}}>
      {open?'Hide my work':'My work and feedback'}
    </button>
    {open&&<div className="mt-3 space-y-3 text-sm">
      <p role="status">{busy?'Please wait…':notice}</p>
      {error&&<p role="alert">{error}</p>}
      {!busy&&<button type="button" className="text-xs underline" onClick={()=>{
        if(page || answer===(latest?.answer??'') || window.confirm('Discard unsaved edits and reload your work?'))void request(0);
      }}>Reload latest</button>}
      {history&&<>
        {history.rows.slice(0,10).map(row=><div key={row.id} className="rounded-xl bg-mist p-3">
          <strong>Version {row.revision} · {row.state==='returned'?'Revision requested':row.state==='marked'?'Marked':'Submitted'}</strong>
          <p className="my-1 text-xs">{new Date(row.submitted_at).toLocaleString()}</p>
          {row.score!==null&&<p className="font-bold">Score {row.score} / {history.total}</p>}
          {row.revision_feedback&&<p className="my-2 whitespace-pre-wrap"><strong>Earlier revision request</strong><br/>{row.revision_feedback}</p>}
          {row.feedback&&<p className="my-2 whitespace-pre-wrap"><strong>Teacher feedback</strong><br/>{row.feedback}</p>}
          <details><summary className="cursor-pointer">View submitted answer</summary>
            <p className="mt-2 whitespace-pre-wrap">{row.answer}</p>
          </details>
        </div>)}
        <div className="flex flex-wrap gap-4">
          {page>0&&<button disabled={busy} className="underline" onClick={()=>request(page-1)}>Newer versions</button>}
          {history.rows.length>10&&<button disabled={busy||(!page&&answer!==latest?.answer)} className="underline"
            onClick={()=>request(page+1)}>Older versions</button>}
        </div>
        {!page&&(latest?.state==='marked'?<p>This mark is final.</p>:history.closed?
          <p>The deadline has passed. Submissions are closed.</p>:
          <form className="space-y-2" onSubmit={e=>{e.preventDefault();void request(0,true);}}>
            <label className="block font-semibold">Your answer
              <textarea required rows={6} maxLength={12000} disabled={busy} value={answer}
                onChange={e=>setAnswer(e.target.value)}
                className="mt-2 w-full rounded-xl border border-line bg-transparent p-3 font-normal"/>
            </label>
            <p className="text-xs text-slate-text">{answer.length} / 12,000 characters · Each submission saves a new version. You can revise until the deadline or final marking.</p>
            <button disabled={busy||!answer.trim()||answer.trim()===latest?.answer}
              className="student-action student-action-primary disabled:opacity-50">{latest?'Resubmit answer':'Submit answer'}</button>
          </form>)}
      </>}
    </div>}
  </div>;
}
