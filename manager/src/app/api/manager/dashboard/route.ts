import {NextResponse} from 'next/server';
import {requireManager} from '@/lib/supabase';
import {demoMode} from '@/lib/demo';
import {canAccess} from '@/lib/permissions';
import type {SupabaseClient} from '@supabase/supabase-js';

export const dynamic='force-dynamic';

// The baseline revenue RPC combines academies. Use only approved rows in the
// selected academy, advancing by ID even if PostgREST caps the page size.
async function revenue(db:SupabaseClient,org:string){
  let cents=0;
  let cursor:string|undefined;
  for(;;){
    let page=db.from('mm_invoices').select('id,amount')
      .eq('organisation_id',org).eq('status','approved').order('id').limit(500);
    if(cursor) page=page.gt('id',cursor);
    const {data,error}=await page;
    if(error || !data) throw new Error('Revenue unavailable');
    if(!data.length) return cents/100;
    for(const row of data) cents+=Math.round(Number(row.amount)*100);
    const next=data.at(-1)?.id;
    if(!Number.isSafeInteger(cents) || !next || next===cursor) throw new Error('Invalid revenue page');
    cursor=next;
  }
}

export async function GET(){
  if(demoMode)return NextResponse.json({error:'Preview only'},{status:409});
  const auth=await requireManager();
  if(!auth.authorized || !auth.organisationId)return NextResponse.json({error:'Unauthorized'},{status:403});
  const org=auth.organisationId;
  const db=auth.supabase;
  const allowed=['students','tutors','courses','lessons','recordings','invoices','products',
    'recording-orders','merchandise-orders'].filter(slug=>canAccess(auth.role,slug));
  async function count(slug:string,table:string,role?:string){
    if(!allowed.includes(slug))return;
    let query=db.from(table).select('id',{count:'exact',head:true}).eq('organisation_id',org);
    if(role) query=query.eq('role',role);
    const {count,error}=await query;
    if(error)throw new Error('Count unavailable');
    return count??0;
  }
  async function finance(){
    if(!allowed.includes('invoices'))return {};
    const pending=await db.from('mm_invoices').select('id',{count:'exact',head:true})
      .eq('organisation_id',org).eq('status','pending');
    if(pending.error)throw new Error('Invoices unavailable');
    return {pendingInvoices:pending.count??0,approvedRevenue:await revenue(db,org),monthlyRevenue:[],recent:[]};
  }
  async function schedule(){
    if(!allowed.includes('lessons'))return;
    const {data,error}=await db.from('sessions').select('id,title,starts_at,ends_at,status')
      .eq('organisation_id',org).eq('status','scheduled').gte('ends_at',new Date().toISOString())
      .order('starts_at',{ascending:true}).limit(5);
    if(error)throw new Error('Schedule unavailable');
    return data??[];
  }
  try {
    const [students,tutors,courses,lessons,recordings,invoices,products,financial,upcoming]=await Promise.all([
      count('students','memberships','student'),count('tutors','memberships','teacher'),
      count('courses','classes'),count('lessons','sessions'),count('recordings','recordings'),
      count('invoices','mm_invoices'),count('products','mm_products'),finance(),schedule()
    ]);
    return NextResponse.json({allowed,students,tutors,courses,lessons,invoices,recordings,products,...financial,upcoming},
      {headers:{'Cache-Control':'private, no-store'}});
  } catch {return NextResponse.json({error:'Unable to load dashboard'},{status:503});}
}
