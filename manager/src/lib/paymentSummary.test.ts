import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {PaymentOverview,LatestPayments} from '@/components/PaymentOverview';
import {paymentMoney,paymentSummary} from './paymentSummary';

it('keeps fractional rupees even beyond the numeric safe integer range',()=>{
  expect(paymentMoney('9007199254740993.01')).toBe('LKR 9,007,199,254,740,993.01');
  expect(paymentMoney('0.1')).toBe('LKR 0.10');
});
it('shows all sources and a separate refund total even for a quiet academy',()=>{
  const payments=paymentSummary.parse({approved:'0',refunded:'1.25',recent:[],
    sources:{tickets:{approved:'0',pending:2,refunded:'1.25'}}});
  const html=renderToStaticMarkup(createElement(PaymentOverview,{payments}));
  for(const slug of ['invoices','tickets','recording-orders','tute-orders','merchandise-orders']){
    expect(html).toContain('href="/'+slug+'"');
  }
  expect(html).toContain('2 pending');
  expect(html).toContain('LKR 1.25');
  expect(renderToStaticMarkup(createElement(LatestPayments,{payments}))).toContain('No payment requests yet');
});
it('links the latest payment to its source and rejects unknown destinations',()=>{
  const item={name:'REC-01',source:'recording-orders',status:'approved',amount:'1.01'};
  const payments=paymentSummary.parse({approved:'1.01',refunded:'0',recent:[item],sources:{}});
  const html=renderToStaticMarkup(createElement(LatestPayments,{payments}));
  expect(html).toContain('REC-01');
  expect(html).toContain('LKR 1.01');
  expect(html).toContain('href="/recording-orders"');
  expect(paymentSummary.safeParse({...payments,recent:[{...item,source:'unknown'}]}).success).toBe(false);
});
