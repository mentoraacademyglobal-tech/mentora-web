'use server';

import {cookies} from 'next/headers';
import {ACADEMY_COOKIE} from './academies';
import {supabaseServer} from './supabase';

export async function logoutManager():Promise<boolean> {
  try {
    // Supabase JS also treats generic 401/403/404 responses as successful
    // sign-outs. Keep the session retryable unless Auth confirmed revocation.
    const client=await supabaseServer(async (input,init)=>{
      const url=new URL(input instanceof Request ? input.url : String(input));
      const response=await fetch(input,{...init,redirect:'error',cache:'no-store'});
      if(url.pathname==='/auth/v1/logout' && [401,403,404].includes(response.status)){
        const body=await response.clone().json().catch(()=>null);
        if(body?.error_code!=='session_not_found' && body?.error_code!=='user_not_found'){
          return Response.json({message:'Logout unconfirmed'},{status:400});
        }
      }
      return response;
    });
    const {error}=await client.auth.signOut({scope:'global'});
    if(error)return false;
    (await cookies()).delete(ACADEMY_COOKIE);
    return true;
  } catch {
    return false;
  }
}
