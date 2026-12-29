'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {studentFetch as sendRequest} from '@/lib/studentFetch';
import styles from './Inbox.module.css';

type Summary={messages:number;count:number;items:{kind:'announcement'|'reply';id:string;topic:string|null;title:string}[]};
async function fetchUpdates(link?:string,item?:string,signal?:AbortSignal):Promise<Summary>{
  const response=await sendRequest('/api/student/updates',{method:'POST',signal,redirect:'error',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({link,item})});
  if(!response.ok)throw new Error();
  return response.json();
}

export default function Updates({link,badge=false}:{link?:string;badge?:boolean}){
  const [summary,set]=useState<Summary>();
  const [error,fail]=useState(false);
  const [busy,wait]=useState(false);
  useEffect(()=>{
    let controller=new AbortController();
    function refresh(){
      if(document.hidden)return;
      controller.abort();
      controller=new AbortController();
      const {signal}=controller;
      fetchUpdates(link,undefined,signal).then(data=>{
        if(!signal.aborted){set(data);fail(false);}
      }).catch(()=>{if(!signal.aborted){set(undefined);fail(true);}});
    }
    refresh();
    const timer=setInterval(refresh,90000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('mentora-updates',refresh);
    return ()=>{
      controller.abort();clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('mentora-updates',refresh);
    };
  },[link]);

  async function read(item:string){
    wait(true);
    try{
      set(await fetchUpdates(link,item));
      fail(false);
      window.dispatchEvent(new Event('mentora-updates'));
    }catch{set(undefined);fail(true);}
    finally{wait(false);}
  }
  if(badge){
    const count=summary?summary.count+summary.messages:0;
    return <><span className={styles.sr}>Inbox</span>{count?<span style={{position:'absolute',top:-5,right:-7,background:'#a32841',color:'white',
      fontSize:11,fontWeight:750,borderRadius:14,padding:'2px 5px',lineHeight:1.4}}>{count>99?'99+':count}<span className={styles.sr}> unread</span></span>:null}</>;
  }
  return <section className={styles.panel} aria-label="Notifications">
    <h2 aria-live="polite">Notifications{summary?' · '+summary.count+' unread':''}</h2>
    {error&&<p role="alert">Unable to load updates. Refresh your inbox.</p>}
    {summary&&<small>Announcements and discussion replies · Private messages are counted separately.</small>}
    {summary?.items.map(item=><article key={item.id}>
      <p>{item.topic?<Link href={'/forum/'+item.topic}>New reply · {item.title}</Link>:'Announcement · '+item.title}</p>
      <button disabled={busy} onClick={()=>read(item.id)}>Mark notification as read</button>
    </article>)}
    {summary&&summary.count>20&&<small>Showing the latest 20 unread updates.</small>}
  </section>;
}
