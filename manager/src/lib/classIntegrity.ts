import {NextResponse} from 'next/server';

export function classConflict(code?:string) {
  const message=code==='M3101' ? 'Check the subject and published syllabus in this academy. A syllabus in use cannot move to another subject.'
    :code==='M3102' ? 'Choose an active teacher in this academy.'
    :code==='M3103' ? 'Several subjects share this name. Use a unique subject name before creating the class.'
    :null;
  return message ? NextResponse.json({error:message},{status:409}) : null;
}
