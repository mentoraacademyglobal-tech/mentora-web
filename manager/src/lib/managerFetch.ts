// Bind requests to the academy displayed in this tab. The server independently
// verifies the current user, membership and selected academy on every request.
export function managerFetch(url:string,init:RequestInit={}){
  const academy=document.querySelector<HTMLElement>('[data-manager-academy]')?.dataset.managerAcademy;
  if(!academy) throw new Error('Choose an academy before continuing.');
  const headers=new Headers(init.headers);
  headers.set('x-mentora-academy',academy);
  return fetch(url,{...init,headers,cache:'no-store'});
}
