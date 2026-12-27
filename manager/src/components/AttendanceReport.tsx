'use client';
import {useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';
import {attendanceRate,type Counts} from '@/lib/attendanceRate';
import styles from './Attendance.module.css';

type Row=Counts & {
  class_id:string;course:string;term:string|null;student_id:string;learner:string;
  history:{title:string;starts_at:string;mark:string}[];
};
type Report={totals:Counts & {groups:number};rows:Row[]};
type Filters={from:string;to:string;search:string};
const utcDay=(time:number)=>new Date(time).toISOString().slice(0,10);

function Summary({counts}:{counts:Counts}){
  return <div className={styles.counts}>
    <strong>{attendanceRate(counts)}</strong>
    <span>{counts.present} present</span><span>{counts.late} late</span>
    <span>{counts.absent} absent</span><span>{counts.excused} excused</span>
  </div>;
}

export default function AttendanceReport(){
  const [filters,setFilters]=useState<Filters>(()=>({
    from:utcDay(Date.now()-29*86400000),to:utcDay(Date.now()),search:''
  }));
  const [report,setReport]=useState<Report|null>(null);
  const [page,setPage]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  function change(field:keyof Filters,value:string){
    setFilters({...filters,[field]:value});
    setReport(null);
    setError('');
  }
  async function run(next:number){
    setBusy(true);
    setError('');
    setReport(null);
    try{
      const params=new URLSearchParams({...filters,page:String(next)});
      const response=await managerFetch('/api/manager/attendance/report?'+params);
      const data=await response.json();
      if(!response.ok){setError(data.error || 'Unable to load report.');return;}
      setPage(next);
      setReport(data);
    }catch{setError('Unable to load report. Please try again.');}
    finally{setBusy(false);}
  }
  return <div className={styles.panel}>
    <form className={styles.filters} onSubmit={e=>{e.preventDefault();void run(0);}}>
      <label>From (UTC)<input type="date" required disabled={busy} value={filters.from}
        onChange={e=>change('from',e.target.value)}/></label>
      <label>Through (UTC)<input type="date" required disabled={busy} min={filters.from} value={filters.to}
        onChange={e=>change('to',e.target.value)}/></label>
      <label>Class, batch or learner<input type="search" disabled={busy} value={filters.search}
        maxLength={100} onChange={e=>change('search',e.target.value)}/></label>
      <button className="btn btn-primary" disabled={busy}>{busy?'Loading…':'Run report'}</button>
    </form>
    <p className="subhead">Choose up to 366 days. Attendance counts present and late marks out of present, late and absent marks. Excused and unmarked lessons are excluded from the rate.</p>
    {error&&<p role="alert">{error}</p>}
    {report && (report.totals.groups===0 ? <p role="status">No recorded marks match these filters.</p> : <>
      <h2>All matching marks</h2>
      <Summary counts={report.totals}/>
      <p role="status">Showing {page*50+1}–{page*50+report.rows.length} of {report.totals.groups} learner and class pairs. Select a learner to see lesson history.</p>
      {report.rows.map(row=><details className={styles.history} key={row.student_id+row.class_id}>
        <summary>
          <strong>{row.learner || 'Student'} · {row.student_id.slice(0,8)}</strong>
          <span> — {[row.course,row.term].filter(Boolean).join(' · ')}</span>
          <Summary counts={row}/>
        </summary>
        <ul>{row.history.map((item,index)=><li key={index}>
          {new Date(item.starts_at).toISOString().slice(0,16).replace('T',' ')} UTC · {item.title} · <strong>{item.mark}</strong>
        </li>)}</ul>
      </details>)}
      {report.totals.groups>50&&<div className={styles.controls}>
        <button className="btn btn-outline" disabled={!page} onClick={()=>run(page-1)}>Previous</button>
        <button className="btn btn-outline" disabled={(page+1)*50>=report.totals.groups} onClick={()=>run(page+1)}>Next</button>
      </div>}
    </>)}
  </div>;
}
