import { NextResponse } from "next/server";
import { createClient, studentSession } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Saves where the student has got to and whether the recording was completed.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) return new NextResponse(null, { status: 404 });

  const body = (await request.json().catch(() => null)) as { seconds?: unknown; completed?: unknown } | null;
  const seconds = typeof body?.seconds === "number" && Number.isFinite(body.seconds) ? Math.floor(body.seconds) : null;
  const completed = body?.completed === true;

  if (seconds === null || seconds < 0 || seconds > 86400 || (completed && !seconds) ||
      (body?.completed !== undefined && typeof body.completed !== "boolean"))
    return new NextResponse(null, { status: 400 });

  const { selected } = await studentSession();
  if (!selected || request.headers.get("x-mentora-student-academy") !== selected.id)
    return new NextResponse(null, {status:403});
  const supabase = await createClient();

  // The RPC owns sticky completion and the single audit event. Students
  // cannot reliably read that event under the activity table's policies.
  const { error } = await supabase.rpc("save_recording_progress", {
    p_recording: id,
    p_seconds: seconds,
    p_completed: completed,
  });

  if (error) return NextResponse.json(
    {error: 'Recording progress could not be saved.'},
    {status: error.code === '42501' || error.code === 'P0001' ? 403 : 500}
  );

  return new NextResponse(null, { status: 204 });
}
