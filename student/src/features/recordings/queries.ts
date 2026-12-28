import "server-only";
import { allRows } from "@/lib/allRows";
import type { Progress } from "./progress";
import type { SupabaseClient } from "@supabase/supabase-js";
import { one } from "@/lib/relations";
import type { ChapterRow, NodeTag, RecentRecording, RecordingDetail, RecordingRow } from "./types";

const LIST_COLUMNS =
  "id, title, description, duration_seconds, status, created_at, recording_nodes(syllabus_nodes(code, title))";

export async function listClassRecordings(supabase: SupabaseClient, classId: string) {
  const result = await allRows((from,to) => supabase.from("recordings")
    .select(LIST_COLUMNS,{ count:"exact" }).eq("class_id",classId).eq("status","published")
    .order("created_at",{ascending:false}).order("id").range(from,to));
  return result.error ? null : result.data as RecordingRow[];
}

export async function getMyProgress(supabase: SupabaseClient, userId: string) {
  const result = await allRows((from,to) => supabase.from("recording_progress")
    .select("id:recording_id,last_position_seconds,completed,updated_at", { count: "exact" })
    .eq("user_id", userId).order("recording_id").range(from,to));
  return result.error ? null : new Map<string,Progress>(result.data.map(row=>[row.id,row]));
}

export async function getRecording(
  supabase: SupabaseClient,
  classId: string,
  recordingId: string,
): Promise<RecordingDetail | null> {
  const { data } = await supabase
    .from("recordings")
    .select(
      `${LIST_COLUMNS}, class_id, classes(name, term, organisations(timezone))`,
    )
    .eq("id", recordingId)
    .eq("class_id", classId)
    .maybeSingle();
  return (data as RecordingDetail | null) ?? null;
}

export async function listChapters(supabase: SupabaseClient, recordingId: string) {
  const { data } = await supabase
    .from("recording_chapters")
    .select("start_seconds, title")
    .eq("recording_id", recordingId)
    .order("start_seconds");
  return ((data ?? []) as ChapterRow[]).map((c) => ({ start: c.start_seconds, title: c.title }));
}

// Staff who also study here must only see their own classes and individual passes.
export async function listRecentPublished(supabase: SupabaseClient, userId: string, includePasses = true) {
  const [videos,enrolments,passes] = await Promise.all([
    allRows((from,to)=>supabase.from("recordings")
      .select("id, title, class_id, classes(name)", { count: "exact" })
      .eq("status", "published").order("created_at", {ascending:false}).order("id").range(from,to)),
    allRows((from,to)=>supabase.from("enrolments").select("id,class_id",{count:"exact"})
      .eq("student_id",userId).eq("status","active").order("id").range(from,to)),
    includePasses ? allRows((from,to)=>supabase.from("mm_recording_entitlements")
      .select("id,recording_id,expires_at",{count:"exact"}).eq("student_id",userId)
      .is("revoked_at",null).order("id").range(from,to)) : null,
  ]);
  if (videos.error || enrolments.error || passes?.error) return null;
  const active = new Set(enrolments.data.map(row=>row.class_id));
  const now = Date.now();
  const entitled = new Set(passes?.data.filter(row=>!row.expires_at || Date.parse(row.expires_at)>now)
    .map(row=>row.recording_id));
  return videos.data.filter(row=>active.has(row.class_id) || entitled.has(row.id)) as RecentRecording[];
}

export function tagsOf(recording: RecordingRow): NodeTag[] {
  return (recording.recording_nodes ?? [])
    .map((t) => one(t.syllabus_nodes))
    .filter((n): n is NodeTag => Boolean(n));
}

/** Does a recording match a typed syllabus code? "1" matches 1, 1.1, 1.2.3 and so on. */
export function matchesTopic(recording: RecordingRow, code: string): boolean {
  return tagsOf(recording).some((t) => t.code === code || (t.code ?? "").startsWith(`${code}.`));
}
