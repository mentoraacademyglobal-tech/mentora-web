import {NextResponse} from 'next/server';
import {requireManager} from '@/lib/supabase';
import {demoMode} from '@/lib/demo';
import {canAccess} from '@/lib/permissions';
import {paymentSummary} from '@/lib/paymentSummary';

export const dynamic='force-dynamic';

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
    const {data,error}=await db.rpc('mm_payment_summary',{p_org:org});
    if(error)throw new Error('Payments unavailable');
    const payments=paymentSummary.parse(data);
    return {payments,pendingInvoices:payments.sources.invoices?.pending??0};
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
