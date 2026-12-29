import Inbox from '@/components/Inbox';
import {studentSession} from '@/lib/supabase/server';
import {redirect} from 'next/navigation';

export const metadata={title:'Academy inbox'};
export default async function MessagesPage(){
  const {selected}=await studentSession();
  if(!selected)redirect('/choose-academy');
  return <Inbox key={selected.id}/>;
}
