'use client';
import {useEffect,useRef,useState} from 'react';
import {managerFetch as sendRequest} from '@/lib/managerFetch';
import type {Mail,Operation} from '@/lib/inbox';
import Updates from './Updates';
import styles from './Inbox.module.css';

async function fetchMail(op:Operation,signal?:AbortSignal):Promise<Mail>{
  const response=await sendRequest('/api/manager/inbox',{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(op)});
  if(!response.ok)throw response.status;
  return response.json();
}

function date(value:string){
  return new Date(value).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});
}

export default function Inbox({link}:{link?:string}){
  const [mail,setMail]=useState<Mail>();
  const [page,setPage]=useState(0);
  const [peer,setPeer]=useState('');
  const [body,setBody]=useState('');
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [status,setStatus]=useState('');
  const nonce=useRef('');
  const compose=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    fetchMail({action:'list',page:0,link},signal)
      .then(data=>{if(!signal.aborted)setMail(data);})
      .catch(()=>{if(!signal.aborted)setError('Inbox unavailable. Please retry.');})
      .finally(()=>{if(!signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[link]);

  async function load(op:Operation){
    setBusy(true);
    setError('');
    setStatus('');
    try{
      setMail(await fetchMail({...op,link}));
      window.dispatchEvent(new Event('mentora-updates'));
      setPage(op.action==='send'?0:op.page);
      if(op.action==='send'){
        setBody('');
        nonce.current='';
        setStatus('Message sent.');
      }
    }catch(reason){
      if(reason===429)setError('Sending too quickly. Try again in a minute.');
      else if(reason===401||reason===403){
        setMail(undefined);
        setError('Access changed. Check your account and academy.');
      }else setError(op.action==='send'?'Delivery unconfirmed. Retry the same message safely.':'Inbox unavailable. Please retry.');
    }finally{
      setBusy(false);
    }
  }

  const contacts=new Map(mail?.contacts.map(c=>[c.id,c.label+' · '+c.kind.replaceAll('_',' ')]));
  function choose(id:string){
    if(peer!==id)nonce.current='';
    setPeer(id);
  }
  const Heading=link?'h2':'h1';
  return <section className={styles.inbox} aria-label="Academy inbox" aria-busy={busy}>
    <header><Heading>Academy inbox</Heading>
      <button disabled={busy} onClick={()=>load({action:'list',page:0})}>Refresh</button>
    </header>
    <div role="status">{busy?'Updating inbox…':status}</div>
    {error&&<p role="alert">{error}</p>}
    {mail&&<>
      <Updates link={link}/>
      <div className={styles.panel}>
        <h2>Announcements</h2>
        {!mail.notices.length&&<p>No announcements yet</p>}
        {mail.notices.map(n=><article key={n.id}>
          <small>{n.course||'Academy'} · {date(n.published)}</small>
          <h3>{n.name}</h3>{n.description&&<p>{n.description}</p>}
        </article>)}
      </div>
      <div className={styles.panel}>
        <h2>Private messages · {mail.unread} unread</h2>
        {contacts.size?<form onSubmit={e=>{
          e.preventDefault();
          if(!body.trim()||!contacts.has(peer)||busy)return;
          nonce.current||=crypto.randomUUID();
          void load({action:'send',peer,body,nonce:nonce.current});
        }}>
          <label>To<select required disabled={busy} value={contacts.has(peer)?peer:''} onChange={e=>choose(e.target.value)}>
            <option value="">Choose a recipient</option>
            {Array.from(contacts,([id,name])=><option key={id} value={id}>{name} · {id.slice(0,8)}</option>)}
          </select></label>
          <label>Message<textarea rows={3} required maxLength={2000} ref={compose} disabled={busy}
            value={body} onChange={e=>{nonce.current='';setBody(e.target.value);}}/></label>
          <footer><small>{body.length} / 2000</small>
            <button disabled={busy||!body.trim()||!contacts.has(peer)}>Send message</button></footer>
        </form>:<p>No contacts available.</p>}
        {!mail.messages.length&&<p>No messages on this page.</p>}
        {mail.messages.map(m=><article key={m.id}>
          <h3>{m.outgoing?'To':'From'} {contacts.get(m.peer)} · {m.peer.slice(0,8)}</h3>
          <small>{date(m.sent)} · {m.seen?'Read':m.outgoing?'Sent':'Unread'}</small>
          <p>{m.body}</p>
          {!m.outgoing&&<footer>
            <button disabled={busy||Boolean(body&&peer!==m.peer)} onClick={()=>{choose(m.peer);compose.current?.focus();}}>Reply</button>
            {!m.seen&&<button disabled={busy} onClick={()=>load({action:'read',item:m.id,page})}>Mark as read</button>}
          </footer>}
        </article>)}
        {(page>0||mail.total>20)&&<footer>
          <button disabled={busy||!page} onClick={()=>load({action:'list',page:page-1})}>Newer</button>
          <small>Page {page+1}</small>
          <button disabled={busy||mail.total<=20*(page+1)} onClick={()=>load({action:'list',page:page+1})}>Older</button>
        </footer>}
      </div>
    </>}
  </section>;
}
