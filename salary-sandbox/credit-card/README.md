# Credit-card lab (isolated validation phase)

Open `salary-sandbox/credit-card/index.html`. This is an independent, in-memory trial with synthetic data only. It intentionally has no credentials, Firebase connection, bank access, storage, or operational transaction-writing code. No changes to existing application entrypoints, ledger, cloud rules, APK, or service worker.

- All calculations use integer JOD fils; the available credit is not cash.
- The opening cutover snapshot is `credit limit - available credit`; remaining installment principal is a breakdown of this opening exposure, not another expense. Do not infer outstanding debt when there are pending authorizations, disputed/foreign-currency amounts, or credit-balance adjustments; reconcile the bank's actual posted balances first.
- Explicit statement dates and amounts are authoritative. The suggested due date is the final day of the next month; this can be corrected to the actual statement date. A card repayment reduces used credit once; only a payment explicitly allocated to a statement reduces that statement's unpaid amount in the lab.
- Installment projections are not posted as transactions, and final installment is calculated from verified outstanding principal; confirm the remaining number and the bank schedule before activation. The lab rejects movements on or before cutover, duplicates and impossible plan inputs. Unallocated differences are shown, not automatically corrected.
- Production migration remains gated: export/read and reconcile existing card account and actual statement; identify existing purchases, settlements, installment principal and statement dues; obtain owner approval on cutover; design cloud-only per-account metadata plus stable canonical movement references. Existing financial reports must exclude available credit from funds available and must not double-count plan principal. Existing transactions remain unchanged. No imported synthetic fixtures.

Tests: `node --test tests/credit-card-lab.test.cjs`; `node tests/credit-card-lab-browser.cjs` (requires Playwright Chromium).
