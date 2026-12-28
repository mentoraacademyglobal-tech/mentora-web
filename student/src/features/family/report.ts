import { z } from 'zod';

const count = z.number().int().nonnegative();
const course = z.string().nullable();
const result = z.object({
  name:z.string(), course, score:z.number(), total:z.number().nullable()
});
const schema = z.object({
  links:z.array(z.object({id:z.uuid(),name:z.string(),academy:z.string()})),
  report:z.object({
    classes:z.array(z.object({
      name:z.string(),term:z.string().nullable(),present:count,late:count,absent:count,excused:count,
      available:count,completed:count
    }).refine(row=>row.completed<=row.available)),
    work:z.array(result.extend({
      score:z.number().nullable(), state:z.enum(['pending','submitted','returned','marked']),
      due_at:z.string().nullable(),feedback:z.string().nullable()
    })),
    exams:z.array(result.extend({submitted_at:z.string()}))
  }).nullable()
});

export function parseFamily(data:unknown, link:string|null){
  const parsed=schema.safeParse(data);
  if(!parsed.success)return null;
  const {links,report}=parsed.data;
  const selected=links.find(row=>row.id===link);
  if(link ? !selected || !report : report!==null)return null;
  return {links,report,selected};
}
export type Family = NonNullable<ReturnType<typeof parseFamily>>;

export function points(score:number|null,total:number|null){
  if(score===null)return '';
  return total && total>0 ? `${score} / ${total}` : `${score} points`;
}
