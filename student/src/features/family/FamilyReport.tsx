import {Metric,Surface} from '@/components/ui/StudentUI';
import {points,type Family} from './report';

const labels={pending:'Not submitted',submitted:'Awaiting review',returned:'Revision requested',marked:'Reviewed'};
const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

export default function FamilyReport({family}:{family:Family}){
  const {links,selected,report}=family;
  if(!links.length)return <Surface title="No verified learners yet">
    <p>Use an invitation from the academy or ask the academy to verify your link.</p>
  </Surface>;
  const classes=report?.classes??[];
  const available=classes.reduce((sum,c)=>sum+c.available,0);
  const completed=classes.reduce((sum,c)=>sum+c.completed,0);
  return <>
    <nav aria-label="Linked learners" className="flex flex-wrap gap-3">
      {links.map(link=><a key={link.id} href={`?link=${link.id}`} aria-current={link.id===selected?.id?'page':undefined}
        className="min-w-0 rounded-2xl border border-line bg-card px-5 py-3 aria-[current=page]:border-deep aria-[current=page]:bg-deep aria-[current=page]:text-white">
        <strong className="block">{link.name}</strong><span className="text-xs">{link.academy}</span>
      </a>)}
    </nav>
    {!selected || !report ? <p>Choose a learner to view their progress.</p> : <>
      <div className="student-hero p-6">
        <p className="student-kicker !text-mint">{selected.academy}</p>
        <h2 className="mt-2 text-2xl font-bold">{selected.name}</h2>
        <p className="mt-2 text-sm">Active classes and published work at this academy</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Metric label="Active classes" value={classes.length} icon="book"/>
        <Metric label="Recordings completed" value={available?`${completed} / ${available}`:'—'} icon="video"/>
        <Metric label="Revisions requested" value={report.work.filter(w=>w.state==='returned').length}/>
        <Metric label="Graded exams" value={report.exams.length}/>
      </div>
      <Surface title="Attendance and recordings" description="Only recorded attendance counts. Unmarked lessons are excluded.">
        {!classes.length && <p>No active classes.</p>}
        <div className="grid gap-4 md:grid-cols-2">{classes.map((c,i)=>
          <article className="rounded-xl border border-line p-4" key={i}>
            <h3 className="font-bold">{c.name}{c.term && ' · '+c.term}</h3>
            {c.present+c.late+c.absent+c.excused ? <dl className="my-4 flex flex-wrap gap-5">
              {(['present','late','absent','excused'] as const).map(mark=><div key={mark}>
                <dt className="text-xs capitalize text-slate-text">{mark}</dt>
                <dd className="text-lg font-bold">{c[mark]}</dd>
              </div>)}
            </dl> : <p className="my-3">No attendance recorded yet.</p>}
            {c.available ? <>
              <p>{c.completed} of {c.available} recordings completed</p>
              <progress aria-label={c.name+' recordings completed'} className="mt-2 h-2 w-full accent-emerald-700" value={c.completed} max={c.available}/>
            </> : <p>No published recordings.</p>}
          </article>)}</div>
      </Surface>
      <Surface title="Assignments and feedback" description="Latest submission for each published assignment. Dates are in UTC.">
        {!report.work.length && <p>No published assignments.</p>}
        {report.work.map((w,i)=><article key={i} className="border-t border-line py-4">
          <div className="flex flex-wrap justify-between gap-2">
            <h3 className="font-bold">{w.name}</h3>
            <strong>{labels[w.state]} {points(w.score,w.total)}</strong>
          </div>
          <p className="mt-1 text-xs text-slate-text">{w.course??'Academy-wide'}{w.due_at && ' · Due '+date.format(new Date(w.due_at))}</p>
          {w.feedback && <p className="mt-3 rounded-xl bg-mist p-3 whitespace-pre-wrap"><strong>Teacher feedback</strong><br/>{w.feedback}</p>}
        </article>)}
      </Surface>
      <Surface title="Exam results" description="Submitted and graded exams. Dates are in UTC.">
        {!report.exams.length && <p>No graded exams.</p>}
        {report.exams.map((exam,i)=><article key={i} className="flex flex-wrap justify-between gap-3 border-t border-line py-4">
          <div><h3 className="font-bold">{exam.name}</h3>
            <p className="mt-1 text-xs text-slate-text">{exam.course??'Academy-wide'} · {date.format(new Date(exam.submitted_at))}</p>
          </div>
          <strong>{points(exam.score,exam.total)}</strong>
        </article>)}
      </Surface>
    </>}
  </>;
}
