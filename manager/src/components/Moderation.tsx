'use client';
import {useEffect,useRef,useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';
import styles from './Inbox.module.css';

type Item={id:string;status:string;report?:string};
type Topic=Item&{name:string;course:string|null;reported:boolean};
type Post=Item&{author_role:string;content:string};
type View={rows:Topic[]}|(Item&{name:string;description:string;rows:Post[]});
async function request(input:object,signal?:AbortSignal){
  const res=await managerFetch('/api/manager/discussion',{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  if(!res.ok)throw new Error();
  return res.json();
}
export default function Moderation({canReply}:{canReply:boolean}){
  const [view,setView]=useState<View>();
  const [location,setLocation]=useState<{thread?:string;page:number}>({page:0});
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const {thread,page}=location;
  const heading=useRef<HTMLHeadingElement>(null);
  const returnFocus=useRef(false);
  useEffect(()=>{
    if(!busy && returnFocus.current){
      returnFocus.current=false;
      heading.current?.focus();
    }
  },[busy]);
  useEffect(()=>{
    const ctrl=new AbortController();
    request({action:thread?'review':'list',thread,page},ctrl.signal)
      .then(data=>{if(!ctrl.signal.aborted)setView(data);})
      .catch(()=>{if(!ctrl.signal.aborted)setError('Unable to load discussions. Check your access.');})
      .finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[location,thread,page]);

  function open(id?:string,index=0){
    returnFocus.current=true;
    setError('');setBusy(true);setView(undefined);setLocation({thread:id,page:index});
  }
  async function act(action:string,text:string,post?:string){
    setBusy(true);setError('');
    try{
      await request({action,text,thread,post});
      open(thread,action==='reply'?0:page);
    }catch{
      setBusy(false);setError('Could not confirm this action. Refresh to check the latest discussion and your access.');
    }
  }
  function controls(item:Item,post?:string){
    const actions=item.status==='hidden'?['restore']:['hide',...(!post?[item.status==='closed'?'reopen':'close']:[]),
      ...(item.report?['dismiss']:[])];
    return <>
      {item.report&&<p><strong>Reported</strong> · {item.report}</p>}
      <form aria-label={post?'Moderate reply '+post.slice(0,8):'Moderate topic'} onSubmit={e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
        if(action)void act(action,String(new FormData(form).get('reason')),post);
      }}>
        <label>Moderation reason<textarea rows={2} name="reason" required minLength={3} maxLength={500}
          style={{display:'block',width:'100%',padding:10,border:'1px solid #829699',borderRadius:8,marginBottom:8}}/></label>
        <footer>{actions.map(action=><button key={action} value={action} disabled={busy}>
          {action==='dismiss'?'Dismiss report':action[0].toUpperCase()+action.slice(1)+(post?' reply':' topic')}
        </button>)}</footer>
      </form>
    </>;
  }
  return <section className={styles.inbox} aria-busy={busy}>
    <header><h1 ref={heading} tabIndex={-1}>Forum moderation</h1>
      {thread&&<button disabled={busy} onClick={()=>open()}>All topics</button>}
      <button disabled={busy} onClick={()=>open(thread,page)}>Refresh</button>
    </header>
    {busy&&<p role="status">Updating discussions…</p>}
    {error&&<p role="alert">{error}</p>}
    {view&&<div className={styles.panel}>
      {'id' in view?<><h2>{view.name}</h2><small>Topic · {view.status}</small>
        <p>{view.description}</p>{controls(view)}
        {canReply&&view.status==='active'&&<form onSubmit={e=>{
          e.preventDefault();void act('reply',String(new FormData(e.currentTarget).get('reply')));
        }}>
          <label>Reply to discussion<textarea name="reply" required minLength={2} maxLength={3000}/></label>
          <button disabled={busy}>Publish reply</button>
        </form>}
        <h2>Replies</h2>
        {view.rows.slice(0,20).map(row=><article key={row.id}>
          <small>{row.author_role} · {row.status}</small><p>{row.content}</p>{controls(row,row.id)}
        </article>)}
      </>:<>
        <p>Reported topics and replies appear first. Every decision requires a reason.</p>
        {view.rows.slice(0,20).map(row=><article key={row.id}>
          <small>{row.course||'Academy'} · {row.status}{row.reported?' · Reported':''}</small>
          <h2>{row.name}</h2><button disabled={busy} onClick={()=>open(row.id)}>Review topic</button>
        </article>)}
      </>}
      {!view.rows.length&&<p>No {'id' in view?'replies':'topics'} on this page.</p>}
      {(page>0||view.rows.length>20)&&<footer>
        <button disabled={busy||!page} onClick={()=>open(thread,page-1)}>Previous</button>
        <span>Page {page+1}</span>
        <button disabled={busy||view.rows.length<=20} onClick={()=>open(thread,page+1)}>Next</button>
      </footer>}
    </div>}
  </section>;
}
