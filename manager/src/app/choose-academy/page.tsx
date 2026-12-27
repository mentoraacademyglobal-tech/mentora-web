import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {ACADEMY_COOKIE} from '@/lib/academies';
import {requireManager} from '@/lib/supabase';

async function choose(form:FormData) {
  'use server';
  const {user,academies}=await requireManager();
  if(!user || !academies.length) redirect('/login');
  const selected=academies.find(a=>a.id===form.get('academy'));
  if(!selected) redirect('/choose-academy');
  (await cookies()).set(ACADEMY_COOKIE,user.id+':'+selected.id,{
    httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'
  });
  redirect('/dashboard');
}

export default async function ChooseAcademy(){
  const {user,academies,organisationId}=await requireManager();
  if(!user || !academies.length) redirect('/login');
  return <main className="login-screen">
    <form className="login-card" action={choose}>
      <h1>Choose an academy</h1>
      <p>Your role and permissions depend on the academy. Switching affects all open Manager tabs.</p>
      <label htmlFor="academy">Academy and staff role</label>
      <select id="academy" name="academy" required defaultValue={organisationId??''}>
        <option value="" disabled>Select an academy</option>
        {academies.map(a=><option value={a.id} key={a.id}>
          {a.name} ({a.slug}) — {a.role.replaceAll('_',' ')}
        </option>)}
      </select>
      <button className="btn btn-primary" type="submit">Continue to dashboard</button>
    </form>
  </main>;
}
