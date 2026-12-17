# Manual Payment Reconciliation & Operator Handoff Procedure

## Scope & Policy

When two or more approved orders contend for the last available inventory unit(s) during final settlement, PostgreSQL enforces non-negative inventory atomically:

- The **winning order** decrements stock, commits `transactions.status = 'APPROVED'`, and sets `deliveries.status = 'CONFIRMED'`.
- The **losing order** rolls back every stock decrement via a SQL savepoint inside the same outer transaction and atomically commits:
  1. `transactions.status = 'ERROR'` with an explicit `COMPENSATION_PENDING` `status_message`
  2. `deliveries.status = 'CANCELLED'`
  3. Exactly one durable row in `payment_reconciliation_cases` (`reason = 'PAID_STOCK_EXHAUSTED'`, `status = 'COMPENSATION_PENDING'`)

**No automatic refund or void is attempted by the backend.** There is **no public HTTP endpoint** listing reconciliation cases. Resolution is a least-privilege, operator-driven manual handoff.

---

## Least-Privilege Read-Only Operator Lookup

Authorized operators with read-only database access (`SELECT` on `payment_reconciliation_cases` and explicitly allowlisted columns on `transactions`) must use the following named-column query to inspect open cases:

```sql
SELECT
  c.status AS case_status,
  c.reason,
  c.created_at AS case_created_at,
  c.transaction_id,
  t.reference,
  t.gateway_transaction_id,
  t.total_amount_cents,
  t.currency,
  c.exhausted_product_id
FROM payment_reconciliation_cases c
INNER JOIN transactions t ON t.id = c.transaction_id
WHERE c.status = 'COMPENSATION_PENDING'
ORDER BY c.created_at ASC;
```

### Column Allowlist Rationale

The query returns only the operational identifiers needed to corroborate and reconcile the payment:

| Column | Purpose |
|--------|---------|
| `case_status` | Confirms the case is `COMPENSATION_PENDING` |
| `reason` | Confirms `PAID_STOCK_EXHAUSTED` |
| `case_created_at` | FIFO queue ordering and SLA tracking |
| `transaction_id` | Local UUID for internal support correlation |
| `reference` | Merchant reference sent to the payment gateway |
| `gateway_transaction_id` | Bound payment gateway transaction identifier |
| `total_amount_cents` | Exact integer-cent amount charged |
| `currency` | ISO-4217 currency code (`COP`) |
| `exhausted_product_id` | Product UUID that ran out of stock |

**Strict Data-Handling Prohibitions:**
- **Never** run `SELECT *` on `transactions` or join `customers` / `deliveries` in general queue exports.
- **Never** expose, copy into tickets, or log `attempt_key_digest`, `request_fingerprint`, `Idempotency-Key` values, card/legal tokens, API credentials, integrity/event secrets, card data, or unnecessary customer PII.

---

## Manual Handoff & Anti-Duplicate Action Workflow

1. **Corroborate in the Payment Gateway Console:**
   - Open the authorized sandbox payment gateway operations interface.
   - Look up the transaction using `gateway_transaction_id` and verify that `reference`, `total_amount_cents`, and `currency` match the database row exactly, and confirm the gateway status is `APPROVED`.
2. **Prevent Duplicate Manual Action:**
   - Before initiating any manual void/refund or customer outreach, check the gateway operations interface and your team's incident/support tracker for an existing refund, void, or open ticket referencing `transaction_id` or `gateway_transaction_id`.
   - If a manual action is already in progress or completed, do **not** issue a second refund/void.
3. **Assign Ownership & Record an Audit Reference:**
   - Assign a single named operator to the case in your internal support/operations tracker.
   - Record an immutable external audit reference (support ticket ID and gateway void/refund reference, if applicable) alongside `transaction_id`, `reference`, and `gateway_transaction_id`.
4. **Complete Manual Compensation:**
   - Follow the organization's authorized manual refund/void procedure in the payment gateway operations interface (never via automated backend scripts).
   - Notify the shopper through the authorized support channel using only the minimum required order reference.

---

## Frontend / Phase 4 Caller Behavior Contract

Clients integrating with `POST /api/v1/checkout` and `GET /api/v1/transactions/:id` must adhere to these rules:

1. **Retain Key & Payload for Retries:**
   - Generate one cryptographically random UUIDv4 `Idempotency-Key` per logical checkout submission.
   - Reuse the **exact same `Idempotency-Key` and request payload** when retrying after transport failures or lost responses. Sending a different payload with the same key returns HTTP `409 IDEMPOTENCY_CONFLICT`.
2. **Follow Persisted `transactionId` on `PENDING`:**
   - If `POST /api/v1/checkout` returns HTTP `201` with `status: 'PENDING'` (including ambiguous create recovery such as `GATEWAY_TIMEOUT` or `PAYMENT_CONFIRMATION_PENDING`), poll `GET /api/v1/transactions/:id` using the returned `transactionId`.
3. **Distinguish Preflight vs. Paid-Unfulfillable `409 INSUFFICIENT_STOCK`:**
   - **Preflight stock conflict (no payment attempted):** HTTP `409` with `code: 'INSUFFICIENT_STOCK'` and `details: { productId }` (no `transactionId`, no `compensationStatus`). The shopper may adjust cart quantities and submit a new attempt.
   - **Paid stock exhaustion (payment approved, manual compensation pending):** Initial HTTP `409` with `code: 'INSUFFICIENT_STOCK'` and `details: { productId, transactionId, compensationStatus: 'COMPENSATION_PENDING' }`. Subsequent `GET /api/v1/transactions/:id` or matching `POST /api/v1/checkout` replays return the persisted transaction with `status: 'ERROR'`, `delivery.status: 'CANCELLED'`, and a `statusMessage` containing `COMPENSATION_PENDING`.
4. **Never Charge Again While Ambiguous or Compensation Pending:**
   - When an attempt is `PENDING` or marked `COMPENSATION_PENDING`, display the persisted `transactionId` / `reference` and clear guidance to wait for confirmation or support follow-up. **Do not prompt the shopper to submit a new card charge.**
