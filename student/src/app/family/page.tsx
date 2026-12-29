import Inbox from "@/components/Inbox";
import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createIdentityClient, studentSession } from '@/lib/supabase/server';
import { JoinForm, signOut } from '@/features/identity';
import FamilyReport from '@/features/family/FamilyReport';
import { parseFamily } from '@/features/family/report';

export const metadata={title:'Family progress',robots:{index:false,follow:false}};
type Props={searchParams:Promise<{link?:string|string[]}>};

async function Family({searchParams}:Props){
  const {isParent,academies}=await studentSession();
  if(!isParent)redirect('/dashboard');
  const {link}=await searchParams;
  if(link!==undefined && !z.uuid().safeParse(link).success)redirect('/family');
  const id=typeof link==='string'?link:null;
  const db=await createIdentityClient();
  const {data,error}=await db.rpc('mm_guardian_progress',{p_link:id});
  if(id && error?.code==='42501')redirect('/family');
  const family=error?null:parseFamily(data,id);
  return <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 text-sm text-ink [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="student-kicker">MENTORA · PARENTS AND GUARDIANS</p>
        <h1 className="mt-2 text-3xl font-extrabold">Family progress</h1></div>
      <div className="flex flex-wrap gap-2">
        {!!academies.length && <Link href="/dashboard" className="student-action student-action-secondary">Student dashboard</Link>}
        <form action={signOut}><button className="student-action student-action-secondary">Log out</button></form>
      </div>
    </header>
    {family ? <FamilyReport family={family}/> :
      <p role="alert">Progress is unavailable. Refresh to try again or contact the academy.</p>}
    {family?.selected && <Inbox key={family.selected.id} link={family.selected.id}/>}
    <details className="student-card p-5">
      <summary className="cursor-pointer font-bold">Use an academy invitation</summary>
      <JoinForm/>
    </details>
  </main>;
}

export default function Page(props:Props){
  return <Suspense fallback={<p role="status" className="p-8">Loading family progress…</p>}><Family {...props}/></Suspense>;
}
