import { connection } from "next/server";
import { env } from "@/lib/env";
import { createServerClient } from "@supabase/ssr";
import { cache } from "react";
import { redirect } from "next/navigation";
import { STUDENT_COOKIE, chooseStudentAcademy, studentOptions } from "../academy";
import { academyFetch } from "./academyFetch";
import { cookies, headers } from "next/headers";

async function buildClient(academy?:string|null) {
  // Supabase may read the clock while initializing a session.
  await connection();
  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      global: academy===undefined ? undefined : {fetch:academyFetch(new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin,academy)},
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component. The proxy refreshes sessions, so this is safe to ignore.
          }
        },
      },
    },
  );
}

// Identity flows and verified family link discovery are independent of the
// selected student academy. Student domain queries always use createClient().
export function createIdentityClient(){return buildClient();}

export const studentSession=cache(async()=>{
  const db=await createIdentityClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if(authError || !user)redirect('/login');
  const {data,error,count}=await db.from('memberships')
    .select('role,organisation_id,organisations!inner(name,slug)',{count:'exact'})
    .eq('user_id',user.id).in('role',['student','parent']).eq('status','active').order('organisation_id');
  if(error || !data || count!==data.length)redirect('/account-access');
  const academies=studentOptions(data.filter(row=>row.role==='student'));
  const isParent=data.some(row=>row.role==='parent');
  const selected=chooseStudentAcademy(academies,user.id,(await cookies()).get(STUDENT_COOKIE)?.value);
  return {user,academies,selected,isParent};
});

export async function createClient(){
  const {selected,academies}=await studentSession();
  if(!selected && academies.length)redirect('/choose-academy');
  const rendered=(await headers()).get('x-mentora-student-academy');
  // A stale tab cannot use the current cookie to act on its new academy.
  return buildClient(rendered && rendered!==selected?.id ? null : selected?.id??null);
}
