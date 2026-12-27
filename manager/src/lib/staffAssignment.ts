import {NextResponse} from 'next/server';

export function staffAssignmentError(code:string) {
  const conflicts:Record<string,string> = {
    M2001:'This account has a suspended or archived membership in this academy. Review its status separately.',
    M2002:'This account has multiple staff roles. Review them before assigning a new role.',
    M2003:'The academy must keep at least one active super administrator.',
  };
  if(Object.hasOwn(conflicts,code)) return NextResponse.json({error:conflicts[code]},{status:409});
  if(code==='PGRST202' || code==='42883')
    return NextResponse.json({error:'Staff assignment is unavailable until the database safeguards are installed.'},{status:503});
  return NextResponse.json({error:'Unable to assign this staff role. Check your access and try again.'},{status:code==='42501'?403:400});
}
