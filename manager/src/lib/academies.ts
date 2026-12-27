import { STAFF_ROLES, type StaffRole } from './permissions';

export const ACADEMY_COOKIE='mentora-manager-academy';
export type Academy={id:string; name:string; slug:string; role:StaffRole};
type Membership={
  organisation_id:string; role:string;
  organisations:{name:string;slug:string}|{name:string;slug:string}[]|null;
};

// Role priority applies only inside an academy. A selection never grants access.
export function academyOptions(rows:Membership[]) {
  const options=new Map<string,Academy>();
  for(const row of rows){
    const org=Array.isArray(row.organisations)?row.organisations[0]:row.organisations;
    const id=row.organisation_id;
    const role=STAFF_ROLES.find(r=>r===row.role);
    if(!role || !id || !org?.slug) continue;
    const current=options.get(id);
    if(!current || STAFF_ROLES.indexOf(role)<STAFF_ROLES.indexOf(current.role)){
      options.set(id,{id,name:org.name,slug:org.slug,role});
    }
  }
  return [...options.values()].sort((a,b)=>a.slug.localeCompare(b.slug));
}

export function selectedAcademy(options:Academy[],userId:string,cookie?:string) {
  if(cookie?.startsWith(userId+':')) return options.find(o=>cookie===userId+':'+o.id);
  return options.length===1 ? options[0] : undefined;
}
