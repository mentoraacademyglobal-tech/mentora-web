import {NextResponse} from 'next/server';

export function classConflict(code?:string) {
  const message=code==='M3101' ? 'Check the subject and published syllabus in this academy. A syllabus in use cannot move to another subject.'
    :code==='M3102' ? 'Choose an active teacher in this academy.'
    :code==='M3103' ? 'Several subjects share this name. Use a unique subject name before creating the class.'
    :code==='M3201' ? 'Check the lesson time and class in this academy.'
    :code==='M3202' ? 'This class or teacher already has a lesson at that time. Choose another time or teacher.'
    :code==='M3203' ? 'A lesson with recorded attendance cannot be moved or cancelled.'
    :code==='M4003' ? 'This assignment has submissions. Keep its class and total marks or create a new assignment.'
    :null;
  return message ? NextResponse.json({error:message},{status:409}) : null;
}
