import {Suspense} from 'react';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {studentSession} from '@/lib/supabase/server';
import {STUDENT_COOKIE} from '@/lib/academy';

async function choose(form:FormData){
  'use server';
  const {user,academies}=await studentSession();
  const academy=academies.find(a=>a.id===form.get('academy'));
  if(!academy)redirect('/choose-academy');
  (await cookies()).set(STUDENT_COOKIE,user.id+':'+academy.id,{
    path:'/',sameSite:'lax',httpOnly:true,secure:process.env.NODE_ENV==='production'
  });
  redirect('/dashboard');
}

async function Options(){
  const {academies,selected}=await studentSession();
  if(!academies.length)redirect('/dashboard');
  return <form action={choose} className="w-full max-w-md space-y-5 rounded-3xl bg-white p-8 text-deep shadow-xl">
    <p className="text-xs font-bold uppercase tracking-widest">Mentora · Student Portal</p>
    <h1 className="text-2xl font-bold">Choose your academy</h1>
    <p className="text-sm">Your classes, assessments and purchases follow this selection. Switching applies to all Student Portal tabs.</p>
    <label className="block text-sm font-semibold">Academy
      <select name="academy" className="mt-2 block w-full rounded-xl border p-3" defaultValue={selected?.id??''} required>
        <option value="" disabled>Select an academy</option>
        {academies.map(a=><option key={a.id} value={a.id}>{a.name} ({a.slug})</option>)}
      </select>
    </label>
    <button className="w-full rounded-xl bg-mint px-4 py-3 font-bold text-deep">Continue to dashboard</button>
  </form>;
}

export default function ChooseAcademy(){
  return <main className="flex min-h-screen items-center justify-center bg-deep p-5">
    <Suspense fallback={<p className="text-white">Loading academies…</p>}><Options/></Suspense>
  </main>;
}
