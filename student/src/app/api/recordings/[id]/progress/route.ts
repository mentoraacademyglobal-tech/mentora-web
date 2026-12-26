import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Saves where the student has got to and whether the recording was completed.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) return new NextResponse(null, { status: 404 });

  const body = (await request.json().catch(() => null)) as { seconds?: unknown; completed?: unknown } | null;
  const seconds = typeof body?.seconds === "number" && Number.isFinite(body.seconds) ? Math.floor(body.seconds) : null;
  const completed = body?.completed === true;

  if (seconds === null || seconds < 0 || seconds > 2147483647) return new NextResponse(null, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });

  const failure = () => NextResponse.json(
    { error: "Recording completion could not be synchronized." }, { status: 500 }
  );
  const prior = await supabase.from("mm_student_activity").select("id")
    .eq("student_id", user.id).eq("resource_type", "recording")
    .eq("resource_id", id).eq("action", "recording_completed").limit(1).maybeSingle();

  // Keep completion sticky even when revisiting an earlier position.
  const { error } = await supabase.rpc("save_recording_progress", {
    p_recording: id,
    p_seconds: seconds,
    p_completed: completed || !!prior.data,
  });

  if (error) return NextResponse.json(
    {error: 'Recording progress could not be saved.'},
    {status: error.code === '42501' || error.code === 'P0001' ? 403 : 500}
  );

  if (prior.error) return failure();
  if (completed && !prior.data) {
    const { data: rec, error: lookupError } = await supabase.from("recordings")
      .select("organisation_id, title").eq("id", id).maybeSingle();
    if (lookupError || !rec?.organisation_id) return failure();

    // The unique index arbitrates simultaneous first completions across workers.
    const { error: insertError } = await supabase.from("mm_student_activity").insert({
      organisation_id: rec.organisation_id,
      student_id: user.id,
      action: "recording_completed",
      resource_type: "recording",
      resource_id: id,
      metadata: { title: rec.title, seconds, timestamp: new Date().toISOString() },
    });
    if (insertError && (insertError.code !== "23505" ||
        !insertError.message.includes("mm_student_activity_recording_completed_once"))) return failure();
  }

  return new NextResponse(null, { status: 204 });
}
