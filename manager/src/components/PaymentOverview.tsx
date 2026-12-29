import Link from 'next/link';
import {paymentLabels,paymentMoney,type PaymentSummary} from '@/lib/paymentSummary';

export function PaymentOverview({payments}:{payments:PaymentSummary}){
  return <section className="panel" aria-label="Payment overview">
    <div className="panel-head"><div>
      <h3>Payment overview</h3>
      <p>Current payment status across all orders. Approved amounts exclude refunds.</p>
    </div><span className="soft-pill">All time</span></div>
    <div className="transaction-list">
      {(Object.keys(paymentLabels) as (keyof typeof paymentLabels)[]).map(source=>{
        const row=payments.sources[source];
        return <Link href={'/'+source} key={source} className="transaction-row">
          <div className="txn-name"><b>{paymentLabels[source]}</b><span>{row?.pending??0} pending</span></div>
          <div className="txn-value"><b>{paymentMoney(row?.approved??'0')}</b>
            <span>Refunded {paymentMoney(row?.refunded??'0')}</span></div>
        </Link>;
      })}
      <div className="transaction-row"><b>Total refunded</b><strong>{paymentMoney(payments.refunded)}</strong></div>
    </div>
  </section>;
}

export function LatestPayments({payments}:{payments:PaymentSummary}){
  return <section className="panel" aria-label="Latest transactions">
    <div className="panel-head"><div><h3>Latest transactions</h3><p>Recently submitted requests</p></div></div>
    <div className="transaction-list">
      {payments.recent.map(t=><Link className="transaction-row" href={'/'+t.source} key={t.source+'-'+t.name}>
        <div className="txn-name"><b>{t.name}</b><span>{paymentLabels[t.source]}</span></div>
        <div className="txn-value"><b>{paymentMoney(t.amount)}</b><span className={'badge '+t.status}>{t.status}</span></div>
      </Link>)}
      {!payments.recent.length&&<div className="empty-inline">No payment requests yet.</div>}
    </div>
  </section>;
}
