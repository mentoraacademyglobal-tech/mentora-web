import {discuss} from '@/lib/discuss';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){
  return discuss(request,'report',(await params).id);
}
