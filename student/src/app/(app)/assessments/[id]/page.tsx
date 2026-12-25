import QueryFailure from "@/components/ui/QueryFailure";
import { requireUser } from "@/lib/auth";
import ExamRunner from "@/components/exams/ExamRunner";
import { PageHeader } from "@/components/ui/StudentUI";
export default async function TakeExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, user } = await requireUser();
  const { id } = await params;
  const { data: attempt, error } = await supabase
    .from("mm_exam_attempts")
    .select("id,started_at")
    .eq("student_id", user.id)
    .eq("exam_id", id)
    .is("submitted_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return <QueryFailure section="your exam attempt" />;
  const exam = attempt
    ? await supabase.from("mm_exams").select("duration_minutes").eq("id", id).maybeSingle()
    : null;
  if (attempt && !exam?.data) return <QueryFailure section="your exam" />;
  const active =
    attempt && exam?.data
      ? {
          attempt_id: attempt.id,
          started_at: attempt.started_at,
          duration_minutes: exam.data.duration_minutes,
        }
      : null;
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ASSESSMENTS / EXAM"
        title="Exam workspace"
        subtitle="Choose an answer for each question and submit before time expires."
      />
      <ExamRunner key={user.id + id} studentId={user.id} active={active} examId={id} />
    </div>
  );
}
