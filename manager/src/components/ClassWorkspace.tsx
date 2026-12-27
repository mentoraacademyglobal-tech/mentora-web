'use client';
import ClassStudentPicker from './ClassStudentPicker';
import {managerFetch} from '@/lib/managerFetch';
import {datetimeValue} from '@/lib/formValues';
import {optimizeUpload} from '@/lib/optimizeUpload';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {ArrowLeft,RefreshCw,Plus,CheckCircle2} from 'lucide-react';
type Row=Record<string,unknown>;
type Workspace={course:Row;enrollments:Row[];lessons:Row[];recordings:Row[];resources:Row[];truncated:Record<string,boolean>};
type Tab='overview'|'students'|'lessons'|'recordings'|'materials';
type FormKind='lesson'|'recording'|'material'|'enroll'|'edit-course'|null;
const txt=(v:unknown)=>v==null?'':String(v);
const date=(v:unknown)=>v?new Date(String(v)).toLocaleString('en-LK',{dateStyle:'medium',timeStyle:'short'}):'—';
export default function ClassWorkspace({id,canEdit,canEnrol,canUpload,canRecord}:{id:string;canEdit:boolean;canEnrol:boolean;canUpload:boolean;canRecord:boolean}){
 const [data,setData]=useState<Workspace|null>(null);const [tab,setTab]=useState<Tab>('overview');
 const [form,setForm]=useState<FormKind>(null);const [editing,setEditing]=useState<Row|null>(null);
 const [fields,setFields]=useState<Row>({});const [error,setError]=useState('');const [message,setMessage]=useState('');const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);
 const load=useCallback(async()=>{try{
  const res=await managerFetch(`/api/manager/class-workspace/${id}`,{cache:'no-store'});const json=await res.json();if(!res.ok)throw Error(json.error||'Unable to load class');setData(json);
 }catch(e){setError(e instanceof Error?e.message:'Unable to load class');}finally{setLoading(false);}},[id]);
 useEffect(()=>{// The loader only updates state after awaiting the network response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();},[load]);
 function start(kind:FormKind,row:Row|null=null){setForm(kind);setEditing(row);setError('');setMessage('');
  if(kind==='lesson')setFields(row?{...row,starts_at:datetimeValue(row.starts_at),ends_at:datetimeValue(row.ends_at)}:{title:'',starts_at:'',ends_at:'',status:'scheduled'});
  else if(kind==='recording')setFields(row?{title:row.title,description:row.description??'',duration_seconds:row.duration_seconds??0,status:row.status??'draft',youtube_video_id:''}:{title:'',youtube_video_id:'',status:'draft',duration_seconds:0});
  else if(kind==='material')setFields(row?{name:row.name,description:row.description??'',status:row.status??'active',file_path:row.file_path??''}:{name:'',description:'',status:'active',file_path:''});
  else if(kind==='edit-course')setFields({name:data?.course.name??'',term:data?.course.term??'',announcement:data?.course.announcement??'',course_type:data?.course.course_type??'',rate_per_lesson:data?.course.rate_per_lesson??0,discount_amount:data?.course.discount_amount??0,status:data?.course.status??'active'});
  else if(kind==='enroll'){setFields({student_id:'',status:'active'});}
 }
 function set(key:string,value:unknown){setFields(v=>({...v,[key]:value}));}
 async function send(module:string,payload:Row,recordId?:string){const url=`/api/manager/${module}${recordId?`/${recordId}`:''}`;const res=await managerFetch(url,{method:recordId?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const j=await res.json();if(!res.ok)throw Error(j.error||'Unable to save changes');return j;}
 async function save(e:React.FormEvent){e.preventDefault();if(!form)return;setSaving(true);setError('');try{
  if(form==='lesson'){
   const start=Date.parse(txt(fields.starts_at)),end=Date.parse(txt(fields.ends_at));if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Choose a valid start and end time; end must be after start.');
   const payload={title:txt(fields.title).trim(),starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),status:fields.status||'scheduled',...(editing?{}:{class_id:id}),...(txt(fields.join_url).trim()?{join_url:txt(fields.join_url).trim()}:{})};
   await send('lessons',payload,editing?txt(editing.id):undefined);
  }else if(form==='recording'){
   if(!editing&&!txt(fields.youtube_video_id).trim())throw Error('Enter a YouTube video link.');
   await send('recordings',{title:txt(fields.title).trim(),status:fields.status||'draft',description:txt(fields.description),duration_seconds:Number(fields.duration_seconds||0),...(editing?{}:{class_id:id}),...(txt(fields.youtube_video_id).trim()?{youtube_video_id:txt(fields.youtube_video_id).trim()}:{})},editing?txt(editing.id):undefined);
  }else if(form==='material'){
   if(!txt(fields.file_path))throw Error('Upload a file before saving.');
   await send('resources',{name:txt(fields.name).trim(),description:txt(fields.description),status:fields.status||'active',file_path:txt(fields.file_path),...(editing?{}:{class_id:id})},editing?txt(editing.id):undefined);
  }else if(form==='enroll'){
   if(!fields.student_id)throw Error('Select a student.');
   await send('enrollments',{student_id:fields.student_id,class_id:id,status:'active'});
  }else if(form==='edit-course'){
   const rate=Number(fields.rate_per_lesson||0),discount=Number(fields.discount_amount||0);
   if(rate<0||discount<0||discount>rate)throw Error('Discount cannot be more than the lesson fee.');
   await send('courses',{name:txt(fields.name).trim(),term:txt(fields.term),announcement:txt(fields.announcement),course_type:txt(fields.course_type)||null,rate_per_lesson:rate,discount_amount:discount,status:fields.status},id);
  }
  setForm(null);setEditing(null);setMessage('Saved successfully. Student-facing information will follow the existing publication and access rules.');await load();
 }catch(e){setError(e instanceof Error?e.message:'Save failed');}finally{setSaving(false);}}
 async function upload(file:File){setSaving(true);setError('');try{const fd=new FormData();fd.set('file',await optimizeUpload(file, true));fd.set('category','resource');const r=await managerFetch('/api/manager/upload',{method:'POST',body:fd});const j=await r.json();if(!r.ok)throw Error(j.error||'File upload failed');set('file_path',j.path);}catch(e){setError(e instanceof Error?e.message:'Upload failed');}finally{setSaving(false);}}
 async function changeStatus(row:Row,status:'active'|'paused'|'left'){
  const verb={active:'Reactivate',paused:'Pause',left:'End'}[status];
  if(!confirm(verb+' the enrolment for '+txt(row.student_name)+'? Academic history will be retained.'))return;
  setSaving(true);setError('');setMessage('');
  try{
   await send('enrollments',{status},txt(row.id));
   setMessage('Enrolment updated.');
   await load();
  }catch(e){setError(e instanceof Error?e.message:'Unable to update enrolment');}
  finally{setSaving(false);}
 }
 if(loading&&!data)return <section className="page-content">Loading class workspace…</section>;
 if(!data)return <section className="page-content"><Link href="/courses">← Courses</Link><p role="alert" className="error">{error||'Unable to load class'}</p><button className="btn btn-outline" onClick={()=>void load()}>Retry</button></section>;
 const course=data.course;
 const open=course.status==='active'||course.status==='published';
 const canAdd=tab==='students'?canEnrol&&open:tab==='materials'?canUpload:tab==='recordings'?canRecord:true;
 const tabs:{id:Tab;label:string;count?:number}[]=[{id:'overview',label:'Overview'},{id:'students',label:'Students',count:data.enrollments.length},{id:'lessons',label:'Lessons',count:data.lessons.length},{id:'recordings',label:'Recordings',count:data.recordings.length},{id:'materials',label:'Materials',count:data.resources.length}];
 return <section className="page-content class-workspace"><div className="page-heading"><div><Link href="/courses" className="cw-back"><ArrowLeft size={16}/> Back to Courses</Link><p className="eyebrow">MENTORA / CLASS MANAGEMENT</p><h1>{txt(course.name)}</h1><p className="subhead">{txt(course.term)||'No batch or term'} · {txt(course.status)||'Active'}</p></div><div className="heading-actions"><button className="btn btn-outline" onClick={()=>void load()}><RefreshCw size={16}/> Refresh</button>{canEdit&&<button className="btn btn-primary" onClick={()=>start('edit-course')}>Edit class</button>}</div></div>
 {message&&<div role="status" className="success module-notice"><CheckCircle2 size={16}/>{message}</div>}{error&&<div role="alert" className="error module-notice">{error}</div>}
 <div className="cw-tabs" role="group" aria-label="Class sections">{tabs.map(t=><button type="button" aria-pressed={tab===t.id} key={t.id} className={tab===t.id?'cw-tab cw-active':'cw-tab'} onClick={()=>{setTab(t.id);setForm(null);setError('');}}>{t.label}{t.count!==undefined&&<span>{t.count}{data.truncated[t.id==='students'?'enrollments':t.id]?'+' :''}</span>}</button>)}</div>
 {!form&&tab==='overview'&&<div className="cw-grid"><article className="panel cw-card"><h3>Class details</h3><p><b>Term:</b> {txt(course.term)||'Not set'}</p><p><b>Delivery:</b> {txt(course.course_type)||'Not set'}</p><p><b>Lesson fee:</b> Rs. {Number(course.rate_per_lesson||0).toLocaleString('en-LK')}</p><p><b>Discount:</b> Rs. {Number(course.discount_amount||0).toLocaleString('en-LK')}</p><p><b>Announcement:</b> {txt(course.announcement)||'No announcement'}</p>{canEdit&&<button className="btn btn-outline" onClick={()=>start('edit-course')}>Edit details</button>}</article><article className="panel cw-card"><h3>Quick actions</h3><div className="cw-actions">{canEnrol&&open&&<button onClick={()=>{setTab('students');start('enroll');}}>Add student</button>}<button onClick={()=>{setTab('lessons');start('lesson');}}>Schedule lesson</button>{canRecord&&<button onClick={()=>{setTab('recordings');start('recording');}}>Add recording</button>}{canUpload&&<button onClick={()=>{setTab('materials');start('material');}}>Upload material</button>}</div><p className="muted">Students see only the content their enrolment and access rules allow.</p></article></div>}
 {!form&&tab!=='overview'&&<div className="panel cw-card"><div className="cw-section-heading"><div><h3>{tabs.find(t=>t.id===tab)?.label}</h3><p>Manage this class without entering technical IDs.</p></div>{canAdd&&<button className="btn btn-primary" onClick={()=>start(tab==='students'?'enroll':tab==='lessons'?'lesson':tab==='recordings'?'recording':'material')}><Plus size={16}/> {tab==='students'?'Enrol student':tab==='lessons'?'New lesson':tab==='recordings'?'New recording':'Add material'}</button>}</div><div className="table-overflow"><table className="data-table"><thead><tr><th>{tab==='students'?'Student':tab==='lessons'?'Lesson':tab==='recordings'?'Recording':'Material'}</th><th>Status / details</th><th>Actions</th></tr></thead><tbody>{(tab==='students'?data.enrollments:tab==='lessons'?data.lessons:tab==='recordings'?data.recordings:data.resources).map(row=><tr key={txt(row.id)}><td><b>{txt(row.student_name||row.title||row.name)}</b></td><td>{tab==='lessons'?`${date(row.starts_at)} – ${date(row.ends_at)}`:txt(row.status)||'—'}</td><td>{tab==='students'?(canEnrol?<div className="cw-actions">
 {row.status==='active' && <button disabled={saving} onClick={()=>void changeStatus(row,'paused')}>Pause</button>}
 {row.status!=='active' && open && <button disabled={saving} onClick={()=>void changeStatus(row,'active')}>Reactivate</button>}
 {row.status!=='left' && <button disabled={saving} onClick={()=>void changeStatus(row,'left')}>End enrolment</button>}
 </div>:'Read only'):!canAdd?'Read only':<button className="btn btn-outline btn-small" onClick={()=>start(tab==='lessons'?'lesson':tab==='recordings'?'recording':'material',row)}>Edit</button>}</td></tr>)}{(tab==='students'?data.enrollments:tab==='lessons'?data.lessons:tab==='recordings'?data.recordings:data.resources).length===0&&<tr><td colSpan={3}>Nothing here yet. Use the Add button to get started.</td></tr>}</tbody></table></div>{data.truncated[tab==='students'?'enrollments':tab]&&<p className="muted">Showing the most recent 100 records. Use the main module directory for complete lists.</p>}</div>}
 {form&&<div className="panel cw-card cw-editor"><div className="cw-section-heading"><div><h3>{form==='edit-course'?'Edit class':form==='enroll'?'Enrol student':form==='lesson'?'Lesson details':form==='recording'?'Recording details':'Learning material'}</h3><p>Save here to update your shared Mentora database.</p></div><button className="btn btn-outline" onClick={()=>{setForm(null);setError('');}}>Cancel</button></div><form onSubmit={e=>void save(e)} className="cw-form">
 {form==='edit-course'&&<><label>Class name<input required value={txt(fields.name)} onChange={e=>set('name',e.target.value)}/></label><label>Term / batch<input value={txt(fields.term)} onChange={e=>set('term',e.target.value)}/></label><label>Delivery type<select value={txt(fields.course_type)} onChange={e=>set('course_type',e.target.value)}><option value="">Not specified</option>{['online','physical','hybrid','revision','recorded'].map(v=><option key={v}>{v}</option>)}</select></label><label>Lesson rate (LKR)<input type="number" min="0" value={txt(fields.rate_per_lesson)} onChange={e=>set('rate_per_lesson',Number(e.target.value))}/></label><label>Discount (LKR)<input type="number" min="0" value={txt(fields.discount_amount)} onChange={e=>set('discount_amount',Number(e.target.value))}/></label><label>Visibility<select value={txt(fields.status)} onChange={e=>set('status',e.target.value)}>{['active','inactive','draft','published','archived'].map(v=><option key={v}>{v}</option>)}</select></label><label className="cw-wide">Announcement<textarea value={txt(fields.announcement)} onChange={e=>set('announcement',e.target.value)}/></label></>}
 {form==='enroll'&&<ClassStudentPicker existing={new Set(data.enrollments.map(e=>txt(e.student_id)))} onSelect={id=>set('student_id',id)}/>}
 {form==='lesson'&&<><label>Lesson title<input required value={txt(fields.title)} onChange={e=>set('title',e.target.value)}/></label><label>Starts<input required type="datetime-local" step="any" value={txt(fields.starts_at)} onChange={e=>set('starts_at',e.target.value)}/></label><label>Ends<input required type="datetime-local" step="any" value={txt(fields.ends_at)} onChange={e=>set('ends_at',e.target.value)}/></label><label>Status<select value={txt(fields.status)} onChange={e=>set('status',e.target.value)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option></select></label><label className="cw-wide">Student joining link (HTTPS, optional)<input type="url" placeholder="https://meet.google.com/..." value={txt(fields.join_url)} onChange={e=>set('join_url',e.target.value)}/><small>Meeting links are restricted by the existing student join rules.</small></label></>}
 {form==='recording'&&<><label>Recording title<input required value={txt(fields.title)} onChange={e=>set('title',e.target.value)}/></label><label>Video duration (seconds)<input type="number" min="0" value={txt(fields.duration_seconds)} onChange={e=>set('duration_seconds',Number(e.target.value))}/></label><label className="cw-wide">YouTube URL {editing?'(optional: leave blank to keep current source)':''}<input type="url" required={!editing} placeholder="https://www.youtube.com/watch?v=..." value={txt(fields.youtube_video_id)} onChange={e=>set('youtube_video_id',e.target.value)}/><small>Unlisted YouTube does not prevent URL discovery, copying or screen recording. Use protected hosting for premium DRM content.</small></label><label>Publication<select value={txt(fields.status)} onChange={e=>set('status',e.target.value)}><option value="draft">Draft</option><option value="published">Published</option></select></label><label className="cw-wide">Description<textarea value={txt(fields.description)} onChange={e=>set('description',e.target.value)}/></label></>}
 {form==='material'&&<><label>Material title<input required value={txt(fields.name)} onChange={e=>set('name',e.target.value)}/></label><label>Visibility<select value={txt(fields.status)} onChange={e=>set('status',e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></label><label className="cw-wide">Notes<textarea value={txt(fields.description)} onChange={e=>set('description',e.target.value)}/></label><label className="cw-wide">PDF or image (10 MB max)<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void upload(file);}}/><small>{txt(fields.file_path)||'Upload a file before saving.'}</small></label></>}
 {error&&<p role="alert" className="error cw-wide">{error}</p>}<div className="cw-wide"><button className="btn btn-primary" type="submit" disabled={saving||(form==='enroll'&&!fields.student_id)}>{saving?'Saving…':'Save changes'}</button></div></form></div>}
 </section>;
}
