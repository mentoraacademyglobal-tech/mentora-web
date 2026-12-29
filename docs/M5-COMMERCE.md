# M5 commerce audit and first checkpoint

Scope is Project B staging. The review covered the two portal codebases, verified baseline SQL, subsequent migrations and hosted database permissions. No payment provider, bank transfer, actual refund or shipping service was used.

## Findings and work queue

| Area | Existing implementation | Finding and next step |
|---|---|---|
| Payments | Student checkout uses cash or bank deposit. The database calculates prices and checks the receipt path, bucket and owner directory. Finance reviewers approve, reject, cancel or refund. | The checkout request ID survives retries within a dialog, but reopening resets it. No receipt-path uniqueness index was found. Test a lost response and proof reuse across orders. Define how to flag duplicate payments for review without blocking legitimate split payments. |
| Inventory | Merchandise and printed tutes check stock at checkout. Dispatch decrements stock conditionally and writes movement records. | Two checkouts can compete for the same stock before dispatch. Define reservation and release timing. Test last-unit races, failed dispatch rollback, adjustment history and physical returns. Product table UPDATE is granted subject to RLS and no product audit trigger was found. |
| Orders | Approval and dispatch have distinct transitions. The database locks the order and records actions. | Finance has write permission on physical order modules used by dispatch. Confirm whether dispatch must be limited to inventory and administrators. Reconcile cancelled shipments with approved payments and distinguish post-dispatch refunds from returned stock. |
| Entitlements | Course enrolments, recording passes and video tickets depend on funding sources. | Fixed the video discovery and checkout problem below. Next test expired, duplicate and overlapping funding sources, suspension and refunds after access changes. |
| Reporting | The dashboard counted invoices only, with empty chart and recent activity data. | Replaced with the current-status report below. Monthly cash flow requires dated approval and reversal history. Reconcile against the audit trail before adding periods, exports and stock reporting. |

## Implemented

1. [Payment summary](../supabase/migrations/20261230000100_payment_summary.sql) uses the caller's RLS and an explicit active finance or academy admin check. A single query reads invoices, recording orders, video tickets, tutes and merchandise for the selected academy. It returns approved amounts, separate refund totals, pending counts per source and five recent references. Amounts remain decimal strings through formatting. The dashboard never subtracts a refund twice. An approved order with cancelled shipping remains approved until finance changes its payment status. These figures represent present payment states, not bank settlement. The older multi-academy mm_revenue_total function is unused by the portal and remains callable. Review external dependencies before retiring it.
2. [Video catalog](../supabase/migrations/20261230000200_video_catalog_access.sql) removes end-user writes on the updatable metadata view. The store and checkout scope check previously queried the same restricted table needed for playback, so a first-time buyer could be excluded. They now use the selected academy's published metadata view. The protected table still requires a valid entitlement for students.

## Evidence

Both SQL files passed twice in the isolated Project B replay and passed rollback rehearsals before application via the Project B management SQL endpoint. The SQL files in Git are the migration record for this work. Executing SQL directly does not add a Supabase CLI migration history entry.

- Authenticated database role tests covered two academies, finance, admin, student and suspension. Approval retries moved approved LKR 15.54 to 26.65 once. Refund retries returned it to 15.54 with 11.11 reported separately. Rejected and cancelled requests contributed nothing.
- Video tests covered draft and unrelated academy exclusion, synthetic cash checkout retry, pending denial, approval and refund. Independent grants inspection confirmed authenticated SELECT only and no anonymous catalog read. The live payment RPC refused an anonymous request with HTTP 401 and SQLSTATE 42501.
- Both migrations checked fixture rollback. No persistent test accounts were created. Hosted inventory found all 58 expected relations and 33 routines.
- Both portals passed lint, type checks and local builds. Portal tests passed for Manager (161) and Student (163), plus 20 script tests. These checks include rendering and route tests. Authenticated database tests used transaction-local identities. Full signed-in browser journeys, real provider playback and concurrent inventory checks remain open.

## Next checkpoint

Prioritize payment proof review, retry safety and inventory reservation decisions before implementing fulfillment and return reconciliation. Run live Student, Finance and Inventory journeys with synthetic data in Project B, including denied roles and cleanup.
