// PostgREST receives the original authenticated request. RLS still decides access.
// Resource RPCs do not accept an academy, so first resolve the resource under
// the same user and selected organisation. Unknown RPCs fail closed.
const resources:Record<string,[string,string]>={
  get_recording_playback:['recordings','p_recording'],
  save_recording_progress:['recordings','p_recording'],
  join_session:['sessions','p_session'],
  mm_begin_exam:['mm_exams','p_exam'],
  mm_finish_exam:['mm_exam_attempts','p_attempt'],
  mm_order_printed_tute:['mm_tutes','p_item'],
  mm_quote_tute:['mm_tutes','p_item'],
  mm_can_download_tute:['mm_tutes','p_tute'],
};
const purchases:Record<string,string>={class:'classes',recording:'recordings',video:'mm_video_catalog',merchandise:'mm_products'};
const denied=()=>Response.json({code:'42501',message:'Check your selected academy.'},{status:403});
const uuid=/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export function academyFetch(origin:string,academy:string|null,send:typeof fetch=fetch):typeof fetch {
  return async(input,init)=>{
    const request=new Request(input,init);
    const url=new URL(request.url);
    if(url.origin!==origin)return denied();
    if(!url.pathname.startsWith('/rest/v1/'))return send(request);
    const path=url.pathname.slice('/rest/v1/'.length);
    if(path==='profiles' || path==='rpc/mm_portal_access')return send(request);
    if(!academy || !uuid.test(academy))return denied();
    if(path.startsWith('rpc/')){
      const rpc=path.slice(4);
      if(rpc==='mm_take_upload_slot')return send(request);
      if(request.method!=='POST')return denied();
      const body=await request.clone().json();
      if(rpc==='mm_discussion')return body?.p_org===academy && body.p_role==='student' && ['create','reply','report'].includes(body.p_action) ? send(request) : denied();
      if(rpc==='mm_updates')return body?.p_org===academy && body.p_role==='student' && body.p_link===null ? send(request) : denied();
      if(rpc==='mm_inbox')return body?.p_org===academy && body.p_role==='student' && body.p_link===null ? send(request) : denied();
      if(rpc==='mm_coursework'){
        return body?.p_org===academy && ['mine','submit'].includes(body.p_action) ? send(request) : denied();
      }
      if(rpc==='mm_student_heartbeat')return body?.p_academy===academy ? send(request) : denied();
      let target=Object.hasOwn(resources,rpc)?resources[rpc]:undefined;
      if(rpc==='mm_create_purchase' && Object.hasOwn(purchases,body.p_type))target=[purchases[body.p_type],'p_item'];
      if(!target || !uuid.test(body[target[1]]))return denied();
      const check=new URL('/rest/v1/'+target[0],origin);
      check.search=new URLSearchParams({select:'id',id:'eq.'+body[target[1]],organisation_id:'eq.'+academy}).toString();
      const headers=new Headers();
      for(const key of ['apikey','authorization'])headers.set(key,request.headers.get(key)??'');
      const response=await send(check,{headers,cache:'no-store',redirect:'error',signal:request.signal});
      if(!response.ok)return denied();
      const rows=await response.json();
      if(!Array.isArray(rows) || rows.length!==1 || rows[0].id!==body[target[1]])return denied();
      return send(request);
    }
    const key=path==='organisations'?'id':'organisation_id';
    if(request.method==='POST' || request.method==='PATCH'){
      const body=await request.clone().json();
      const rows=Array.isArray(body)?body:[body];
      if(rows.some(row=>!row || (request.method==='POST'||key in row) && row[key]!==academy))return denied();
      if(request.method==='POST')return send(request);
    }
    // Append rather than overwrite a caller's narrower filter.
    url.searchParams.append(key,'eq.'+academy);
    return send(new Request(url,request));
  };
}
