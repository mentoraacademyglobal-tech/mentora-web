import Submission from './Submission';
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Surface } from "@/components/ui/StudentUI";
import { courseworkPage, listCoursework } from "./queries";

export type CourseworkFilters = {workPage?: string | string[]; deadlines?: string | string[]};

export default async function Coursework({db, academy, learner, classId, filters}: {
  db: SupabaseClient; academy: string | null; learner: string; classId?: string; filters: CourseworkFilters;
}) {
  const page = courseworkPage(filters.workPage);
  const past = filters.deadlines === "past";
  const result = await listCoursework(db, {academy, learner, classId, page, past, now: new Date().toISOString()});
  const path = classId ? "/classes/" + encodeURIComponent(classId) : "/assessments";
  const href = (previous: boolean, number = 1) =>
    path + "?deadlines=" + (previous ? "past" : "current") + "&workPage=" + number + "#coursework";
  return <div id="coursework" className="scroll-mt-24">
    <Surface title="Coursework" description={classId ? "Assignments published for this class." : "Published assignments for your classes and academy."}>
      <nav aria-label="Coursework deadlines" className="mb-4 flex flex-wrap gap-2">
        {[false,true].map(previous => <Link key={String(previous)} href={href(previous)}
          aria-current={past === previous ? "page" : undefined}
          className={past === previous ? "student-action student-action-primary" : "student-action student-action-secondary"}>
          {previous ? "Past deadlines" : "Upcoming and undated"}
        </Link>)}
      </nav>
      {!result ? <p role="alert">Coursework is unavailable. Refresh to try again.</p> :
        <div className="space-y-3">
          {!result.items.length && <p className="text-sm text-slate-text">No assignments in this view.</p>}
          {result.items.map(item => <article key={item.id} className="rounded-xl border border-line p-4 [overflow-wrap:anywhere]">
            <p className="text-xs font-semibold text-slate-text">
              {item.courseId && !classId ? <Link className="underline" href={"/classes/" + item.courseId}>{item.audience}</Link> : item.audience}
            </p>
            <h3 className="mt-1 text-sm font-extrabold text-ink">{item.name}</h3>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-text">
              {item.due ? <time dateTime={item.due}>{past ? "Deadline passed" : "Due"} · {item.deadline}</time> : item.deadline}
              {item.marks !== null && <span>{item.marks} marks</span>}
            </div>
            {item.description && <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-semibold">Instructions<span className="sr-only"> for {item.name}</span></summary>
              <p className="mt-2 whitespace-pre-wrap text-slate-text">{item.description}</p>
            </details>}
          {academy&&<Submission key={academy+item.id} assignment={item.id} academy={academy}/>}
          </article>)}
          {(page > 1 || result.more) && <nav aria-label="Coursework pages" className="flex items-center gap-4 text-sm">
            {page > 1 && <Link className="underline" href={href(past,page-1)}>Previous</Link>}
            <span>Page {page}</span>
            {result.more && <Link className="underline" href={href(past,page+1)}>Next</Link>}
          </nav>}
        </div>}
    </Surface>
  </div>;
}
