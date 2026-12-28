'use client';
import {useEffect,useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';

type Course={id:string;name:string;term:string|null};
type Result={rows:Course[];more:boolean};
type Props={id:string;saving:boolean;onEnrol:(course:string)=>Promise<void>};

export default function StudentClassPicker({id,saving,onEnrol}:Props){
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const [selected,setSelected]=useState('');
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);

  function reset(next:number){
    setSelected('');
    setResult(null);
    setError('');
    setPage(next);
  }
  useEffect(()=>{
    if(saving)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      const params=new URLSearchParams({picker:'classes',search,page:String(page)});
      try{
        const res=await managerFetch('/api/manager/student-workspace/'+encodeURIComponent(id)+'?'+params,
          {signal:controller.signal});
        if(!res.ok)throw Error();
        const data:Result=await res.json();
        if(!controller.signal.aborted)setResult(data);
      }catch{
        if(!controller.signal.aborted)setError('Could not load available classes.');
      }
    },search?250:0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[id,search,page,saving,retry]);

  return <div className="sw-picker">
    <form className="sw-enroll" onSubmit={e=>{
      e.preventDefault();
      if(!selected||saving||!result?.rows.some(row=>row.id===selected))return;
      reset(1);
      setSearch('');
      void onEnrol(selected);
    }}>
      <div className="form-field">
        <label htmlFor="sw-class-search">Search class or batch</label>
        <input type="search" id="sw-class-search" maxLength={100} value={search} disabled={saving}
          onChange={e=>{reset(1);setSearch(e.target.value);}}/>
      </div>
      <div className="form-field">
        <label htmlFor="sw-class-select">Select a class</label>
        <select id="sw-class-select" required disabled={saving||!result?.rows.length||!!error}
          value={selected} onChange={e=>setSelected(e.target.value)}>
          <option value="">Choose a class…</option>
          {result?.rows.map(c=><option key={c.id} value={c.id}>{c.name}{c.term?' ('+c.term+')':''}</option>)}
        </select>
      </div>
      <button type="submit" className="btn btn-primary" disabled={saving||!selected||!!error}>Enrol student</button>
    </form>
    {error?<p role="alert">{error} <button className="btn btn-outline btn-small"
      onClick={()=>{reset(page);setRetry(n=>n+1);}}>Retry</button></p>:
      <div className="sw-row-actions">
        {page>1&&<button className="btn btn-outline btn-small" disabled={saving||!result}
          onClick={()=>reset(page-1)}>Previous</button>}
        <span role="status">{!result?'Loading classes…':!result.rows.length?'No available classes on this page.':
          'Page '+page+' · '+result.rows.length+' available on this page'}</span>
        {result?.more&&<button className="btn btn-outline btn-small" disabled={saving}
          onClick={()=>reset(page+1)}>Next</button>}
      </div>}
  </div>;
}
