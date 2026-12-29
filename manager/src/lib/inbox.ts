import {z} from 'zod';

const scope={link:z.uuid().optional()};
const page=z.number().int().min(0).max(100000);
export const operation=z.discriminatedUnion('action',[
  z.strictObject({...scope,action:z.literal('list'),page}),
  z.strictObject({...scope,action:z.literal('read'),item:z.uuid(),page}),
  z.strictObject({...scope,action:z.literal('send'),peer:z.uuid(),body:z.string().trim().min(1).max(2000),nonce:z.uuid()})
]);
export type Operation=z.infer<typeof operation>;

export function parameters(op:Operation){
  return {p_action:op.action,p_link:op.link??null,
    ...(op.action==='send'?{p_peer:op.peer,p_body:op.body,p_nonce:op.nonce}:{p_page:op.page}),
    ...(op.action==='read'?{p_item:op.item}:{})};
}

export const inbox=z.object({
  contacts:z.array(z.object({id:z.uuid(),label:z.string(),kind:z.string()})),
  unread:z.number().int().nonnegative(),total:z.number().int().nonnegative(),
  notices:z.array(z.object({id:z.uuid(),name:z.string(),description:z.string().nullable(),
    course:z.string().nullable(),published:z.string()})),
  messages:z.array(z.object({id:z.uuid(),body:z.string(),sent:z.string(),peer:z.uuid(),
    outgoing:z.boolean(),seen:z.boolean()}))
});
export type Mail=z.infer<typeof inbox>;

export function reply(data:unknown,code?:string){
  const parsed=inbox.safeParse(data);
  const headers={'Cache-Control':'private, no-store'};
  if(code || !parsed.success)return Response.json(null,{headers,status:code==='42501'?403:code==='M4003'?429:503});
  return Response.json(parsed.data,{headers});
}
