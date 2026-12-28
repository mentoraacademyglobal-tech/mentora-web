import { NextResponse } from "next/server";
import { createClient, studentSession } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store, no-cache, must-revalidate" };

// Releases the video ID only to someone allowed to watch this recording, with audit logging.
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Recording not found." }, { status: 404, headers: NO_STORE });

  const {selected} = await studentSession();
  if (!selected || request.headers.get("x-mentora-student-academy") !== selected.id)
    return NextResponse.json({error:"Check your selected academy."}, {status:403,headers:NO_STORE});
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_recording_playback", { p_recording: id });
  if (error || !data || typeof data.video_id !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(data.video_id)) {
    const denied = error?.code === "42501" || error?.code === "P0001";
    return NextResponse.json({error: denied ? "Check your enrolment or video pass." : "The lesson could not be loaded."},
      {status:denied ? 403 : 503, headers:NO_STORE});
  }
  return NextResponse.json({video_id:data.video_id,resume_at:data.resume_at}, {headers:NO_STORE});
}
