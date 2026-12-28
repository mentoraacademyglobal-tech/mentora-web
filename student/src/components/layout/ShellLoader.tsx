import { redirect } from 'next/navigation';
import { studentSession } from '@/lib/supabase/server';
import { requireUser } from "@/lib/auth";
import { getProfileName } from "@/features/identity";
import AppShell from "./AppShell";

/** Student deployment has one shell. Staff use manager.mentora.lk. */
export default async function ShellLoader({ children }: { children: React.ReactNode }) {
  const {academies,selected,isParent}=await studentSession();
  if(isParent && !academies.length)redirect('/family');
  const { supabase, user } = await requireUser();
  const name = (await getProfileName(supabase, user.id)) || user.email?.split("@")[0] || "Student";
  return <AppShell key={selected?.id} academy={selected} canSwitch={academies.length>1} portal="student" name={name} roleLabel="Student" dateLabel="">{children}</AppShell>;
}
