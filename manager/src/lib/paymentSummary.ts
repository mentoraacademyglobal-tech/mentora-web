import {z} from 'zod';

export const paymentLabels={
  invoices:'Invoices',
  'recording-orders':'Recordings',
  tickets:'Video tickets',
  'tute-orders':'Tutes',
  'merchandise-orders':'Merchandise',
} as const;
const source=z.enum(['invoices','recording-orders','tickets','tute-orders','merchandise-orders']);
const amount=z.string().regex(/^\d+(?:\.\d{1,2})?$/);
export const paymentSummary=z.object({
  approved:amount,refunded:amount,
  sources:z.partialRecord(source,z.object({approved:amount,refunded:amount,pending:z.int().nonnegative()})),
  recent:z.array(z.object({name:z.string(),source,status:z.string(),amount})).max(5),
});
export type PaymentSummary=z.infer<typeof paymentSummary>;

// Keep database decimals exact, including totals beyond JS safe integer range.
export function paymentMoney(value:string){
  const [whole,fraction='']=value.split('.');
  return 'LKR '+BigInt(whole).toLocaleString('en-LK')+'.'+fraction.padEnd(2,'0');
}
