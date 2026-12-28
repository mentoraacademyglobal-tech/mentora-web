import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { one } from "@/lib/relations";
import { DEFAULT_TIMEZONE } from "@/lib/time";

type Relation<T> = T | T[] | null;
type Row = {
  id: string;
  name: string;
  description: string | null;
  due_at: string | null;
  total_marks: number | null;
  organisation_id: string;
  course_id: string | null;
  status: string;
  organisations: Relation<{timezone: string | null}>;
  course: Relation<{
    id: string;
    organisation_id: string;
    name: string;
    term: string | null;
    enrolments: {student_id: string; organisation_id: string; status: string}[];
  }>;
};

export function courseworkPage(value?: string | string[]) {
  return typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1;
}

export function deadline(value: string | null, zone: string | null) {
  if (!value) return "No deadline";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "Deadline unavailable";
  const format = (timeZone: string) => new Intl.DateTimeFormat("en-GB", {
    timeZone, dateStyle: "medium", timeStyle: "short",
  }).format(instant) + " · " + timeZone;
  try {
    return format(zone || DEFAULT_TIMEZONE);
  } catch {
    return format("UTC");
  }
}

// Users may have a staff role in addition to student access. Require their own
// active enrolment even when a broader staff policy makes the class readable.
export async function listCoursework(db: SupabaseClient, options: {
  academy: string | null; learner: string; classId?: string; page: number; past: boolean; now: string;
}) {
  const { academy, learner, classId, page, past, now } = options;
  if (!academy) return null;
  let query = db.from("mm_assessments")
    .select(`id,name,description,due_at,total_marks,organisation_id,course_id,status,organisations(timezone),
      course:classes(id,name,term,organisation_id,enrolments!inner(student_id,status,organisation_id))`)
    .eq("organisation_id", academy).eq("status", "published")
    .eq("course.organisation_id", academy)
    .eq("course.enrolments.organisation_id", academy)
    .eq("course.enrolments.student_id", learner).eq("course.enrolments.status", "active")
    .or("course_id.is.null,course.not.is.null");
  if (classId) query = query.eq("course_id", classId);
  query = past ? query.lt("due_at", now) : query.or(`due_at.is.null,due_at.gte.${now}`);
  const start = (page - 1) * 10;
  const { data, error } = await query.order("due_at", {ascending: !past, nullsFirst: false})
    .order("id").range(start, start + 10);
  if (error || !data) return null;

  const items = (data as Row[]).slice(0, 10).flatMap(row => {
    if (row.organisation_id !== academy || row.status !== "published" ||
        (classId && row.course_id !== classId)) return [];
    const course = one(row.course);
    if (row.course_id !== null && (!course || course.id !== row.course_id || course.organisation_id !== academy ||
        !course.enrolments.some(e => e.student_id === learner && e.status === "active" && e.organisation_id === academy))) return [];
    return [{
      id: row.id, name: row.name, description: row.description, marks: row.total_marks,
      due: row.due_at, deadline: deadline(row.due_at, one(row.organisations)?.timezone ?? null),
      courseId: row.course_id, audience: row.course_id ? [course?.name, course?.term].filter(Boolean).join(" · ") : "Academy-wide",
    }];
  });
  return {items, more: data.length > 10};
}
