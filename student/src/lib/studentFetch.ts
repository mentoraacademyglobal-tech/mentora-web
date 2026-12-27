export function studentFetch(url:string,init:RequestInit={}){
  const academy=document.querySelector<HTMLElement>('[data-student-academy]')?.dataset.studentAcademy;
  const headers=new Headers(init.headers);
  headers.set('x-mentora-student-academy',academy||'none');
  return fetch(url,{...init,headers,cache:'no-store'});
}
