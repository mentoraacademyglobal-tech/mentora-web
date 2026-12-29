'use client';
import {useState} from 'react';
import {studentFetch} from '@/lib/studentFetch';

export default function Report({thread,post}:{thread:string;post?:string}){
  const [state,set]=useState('idle');
  if(state==='done')return <p role="status">Report sent for review.</p>;
  return <details className="text-sm">
    <summary className="cursor-pointer font-semibold">Report {post?'reply':'topic'}</summary>
    <form className="mt-3 space-y-2" onSubmit={async e=>{
      e.preventDefault();
      const reason=new FormData(e.currentTarget).get('reason');
      set('saving');
      try{
        const res=await studentFetch('/api/student/forum/'+thread+'/report',{method:'POST',redirect:'error',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({post,reason})});
        if(!res.ok)throw new Error();
        set('done');
      }catch{set('error');}
    }}>
      <label>Reason for moderators<textarea className="block w-full rounded border p-2" required minLength={3} maxLength={500} name="reason"/></label>
      <button className="student-action student-action-secondary" disabled={state==='saving'}>Send report</button>
      {state==='error'&&<p role="alert">Report unavailable. Check the reason and refresh.</p>}
    </form>
  </details>;
}
