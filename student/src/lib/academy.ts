export const STUDENT_COOKIE='mentora-student-academy';
export type Academy={id:string;name:string;slug:string};
type School={name:string;slug:string};
type Enrollment={organisation_id:string;organisations:School|School[]|null};

export function studentOptions(rows:Enrollment[]) {
  const options=new Map<string,Academy>();
  for(const {organisation_id:id,organisations} of rows){
    const school=Array.isArray(organisations)?organisations[0]:organisations;
    if(id && school?.slug) options.set(id,{id,name:school.name,slug:school.slug});
  }
  return [...options.values()].sort((a,b)=>a.slug.localeCompare(b.slug));
}

export function chooseStudentAcademy(options:Academy[],user:string,cookie?:string) {
  if(cookie?.startsWith(user+':'))return options.find(a=>cookie===user+':'+a.id);
  return options.length===1 ? options[0] : undefined;
}
