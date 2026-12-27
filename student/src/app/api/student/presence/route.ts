import { NextResponse } from 'next/server';
import { createClient, studentSession } from '@/lib/supabase/server';

// A heartbeat records a visible page, not proof of attention.
export async function POST(request: Request) {
  const {selected} = await studentSession();
  if (!selected || request.headers.get('x-mentora-student-academy') !== selected.id) {
    return NextResponse.json({error:'Check your selected academy.'},{status:403});
  }
  const raw = await request.json().catch(()=>null);
  const path = typeof raw?.path === 'string' ? raw.path.split(/[?#]/,1)[0].slice(0,180) : '/dashboard';
  const supabase = await createClient();
  const {error} = await supabase.rpc('mm_student_heartbeat',{p_academy:selected.id,p_path:path});
  if (error?.code==='42501') return NextResponse.json({error:'Student access required'},{status:403});
  if (error) return NextResponse.json({error:'Presence service unavailable'},{status:503});
  return NextResponse.json({ok:true},{headers:{'Cache-Control':'no-store'}});
}
