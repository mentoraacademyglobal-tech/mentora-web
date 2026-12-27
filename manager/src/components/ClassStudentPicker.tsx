'use client';
import {useEffect,useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';

type Student={user_id:string;full_name:string;email:string};
const limit=25;

export default function ClassStudentPicker({existing,onSelect}:{
  existing:Set<string>;onSelect:(id:string)=>void;
}){
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [result,setResult]=useState<{rows:Student[];count:number}|null>(null);
  const [error,setError]=useState(false);
  function change(term:string,next:number){
    setSearch(term);
    setPage(next);
    setError(false);
    setResult(null);
    onSelect('');
  }
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const params=new URLSearchParams({status:'active',search,page:String(page),limit:String(limit)});
        const response=await managerFetch('/api/manager/students?'+params,{signal:controller.signal});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(!controller.signal.aborted)setResult(data);
      }catch{
        if(!controller.signal.aborted)setError(true);
      }
    },200);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[page,search]);
  const candidates=result?.rows.filter(row=>!existing.has(row.user_id))??[];
  return <>
    <label>Find an active student
      <input type="search" maxLength={100} placeholder="Name, email or phone" value={search}
        onChange={event=>change(event.target.value,1)}/>
    </label>
    <label>Student
      <select required defaultValue="" onChange={event=>onSelect(event.target.value)}>
        <option value="">{error?'Search unavailable':!result?'Searching…':candidates.length?'Choose a student…':'No new students on this page'}</option>
        {candidates.map(row=><option key={row.user_id} value={row.user_id}>
          {row.full_name || 'Student'}{row.email ? ' · '+row.email : ''}
        </option>)}
      </select>
    </label>
    {error&&<p role="alert">Could not load students. Try another search or reopen this form.</p>}
    {result && (page>1 || result.count>limit) && <div className="cw-actions cw-wide">
      <button type="button" disabled={page===1} onClick={()=>change(search,page-1)}>Previous</button>
      <span aria-live="polite">Page {page} of {Math.max(page,Math.ceil(result.count/limit))}</span>
      <button type="button" disabled={page*limit>=result.count} onClick={()=>change(search,page+1)}>Next</button>
    </div>}
    <p className="muted cw-wide">To resume an existing enrolment, use Reactivate in the class list or open the student’s record.</p>
  </>;
}
