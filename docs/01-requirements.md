# SplitLedger — System Requirements & Financial Invariants

## Domain Scope
SplitLedger is a multi-tender billing, prepaid retainer, and tiered commission engine for studios and consulting practices.

## Non-Negotiable Financial Invariants
1. **Immutable Ledger:** Posted settlements are never updated or deleted. Corrections occur strictly via `VOID` operations that append compensating `REVERSAL` entries to `RetainerLedger`.
2. **Exact-Cent Reconciliation:** The sum of all split tenders on a settlement must equal `Subtotal - DiscountAmount + TaxAmount + TipsTotal` with `0.00` tolerance.
3. **Zero Overdraft Guarantee:** A prepaid retainer's `RemainingAmount` can never drop below `0.00`, enforced via both transactional row locks (`UPDLOCK, HOLDLOCK`) and a database `CHECK (RemainingAmount >= 0)` constraint.
4. **Idempotent Posting:** Every `POST /api/settlements` request requires an `Idempotency-Key` UUID header. Duplicate retries return the original receipt (`IsReplay = true`) without re-charging or double-deducting retainers.
5. **Net Commission Accounting:** Staff commissions are computed in T-SQL from net collected revenue (excluding tax and voided settlements), split across Service vs. Product rates plus a threshold tier accelerator.