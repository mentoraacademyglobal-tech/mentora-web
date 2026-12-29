import {discuss} from '@/lib/discuss';
export function POST(request:Request){return discuss(request,'create');}
