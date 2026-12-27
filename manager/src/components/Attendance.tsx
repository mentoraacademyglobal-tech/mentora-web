'use client';
import {useEffect,useState} from 'react';
import {managerFetch} from '@/lib/managerFetch';
import AttendanceReport from './AttendanceReport';
import styles from './Attendance.module.css';

type Lesson={id:string;title:string;course:string;term:string|null;starts_at:string};
type Entry={student_id:string;name:string;mark:string|null;joined_at:string|null};
const endpoint='/api/manager/attendance/register';
async function load<T>(query:string,body?:object):Promise<T>{
  const res=await managerFetch(endpoint+query,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const result=await res.json();
  if(!res.ok)throw Error(result.error || 'Could not load attendance.');
  return result;
}
function date(value:string){
  return new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
}
export default function Attendance({canWrite}:{canWrite:boolean}){
  const [reporting,setReporting]=useState(false);
  const [lessons,setLessons]=useState<Lesson[]>([]);
  const [rows,setRows]=useState<Entry[]>([]);
  const [page,setPage]=useState(0);
  const [session,setSession]=useState('');
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    let ignore=false;
    load<Lesson[]>('?page='+page).then(data=>{
      if(!ignore)setLessons(data);
    }).catch(e=>{if(!ignore)setError(e.message);}).finally(()=>{if(!ignore)setBusy(false);});
    return ()=>{ignore=true;};
  },[page]);
  function changePage(next:number){
    setPage(next);setSession('');setRows([]);setLessons([]);setError('');setNotice('');setBusy(true);
  }
  async function register(id:string,student?:string,mark?:string){
    setError('');setNotice('');
    if(!student){setSession(id);setRows([]);}
    if(!id)return;
    setBusy(true);
    try{
      const data=await load<Entry[]>(student?'':'?session='+id,student?{session:id,student,mark}:undefined);
      setRows(data);
      if(student)setNotice('Attendance saved.');
    }catch(e){setError(e instanceof Error?e.message:'Unable to load attendance.');}
    finally{setBusy(false);}
  }
  return <section className="page-content module-page">
    <div className="page-heading"><div>
      <p className="eyebrow">ACADEMICS</p><h1>Attendance</h1>
      {!reporting&&<p className="subhead">Choose a lesson that has started. First join times are shown for reference. Only staff marks count toward attendance.</p>}
    </div>
      <button className="btn btn-outline" disabled={busy} onClick={()=>setReporting(!reporting)}>
        {reporting?'Back to register':'Attendance report'}
      </button>
    </div>
    {reporting?<AttendanceReport/>:<div className={styles.panel}>
      <label htmlFor="lesson">Class and lesson · Local time</label>
      <select id="lesson" disabled={busy} value={session} onChange={e=>register(e.target.value)}>
        <option value="">{lessons.length || busy || error?'Select a lesson':'No lessons on this page'}</option>
        {lessons.map(l=><option key={l.id} value={l.id}>{[l.course,l.term,l.title,date(l.starts_at)].filter(Boolean).join(' · ')}</option>)}
      </select>
      <div className={styles.controls}>
        <button className="btn btn-outline" disabled={busy||!page} onClick={()=>changePage(page-1)}>Newer</button>
        <button className="btn btn-outline" disabled={busy||lessons.length<30} onClick={()=>changePage(page+1)}>Older</button>
        {session&&<button className="btn btn-outline" disabled={busy} onClick={()=>register(session)}>Refresh</button>}
      </div>
      <div role="status">{busy?'Updating…':notice}</div>
      {error&&<p role="alert">{error}</p>}
      {session&&!error&&!busy&&!rows.length&&<p>No eligible active students for this lesson.</p>}
      {!!rows.length&&<h2>{rows.filter(r=>r.mark).length} of {rows.length} marked</h2>}
      {rows.map(r=>{
        const label=(r.name || 'Student')+' · '+r.student_id.slice(0,8);
        return <div className={styles.entry} key={r.student_id}>
          <div><strong>{label}</strong><div>{r.joined_at?'First join '+date(r.joined_at):'No join recorded'}</div></div>
          <select aria-label={'Attendance for '+label} value={r.mark??''} disabled={!canWrite||busy}
            onChange={e=>register(session,r.student_id,e.target.value)}>
            <option value="" disabled>Unmarked</option>
            <option value="present">Present</option><option value="late">Late</option>
            <option value="absent">Absent</option><option value="excused">Excused</option>
          </select>
        </div>;
      })}
    </div>}
  </section>;
}
