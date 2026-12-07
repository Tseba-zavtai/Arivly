# Monthly credit audit — 2026-12-02

The production functions `refresh_post_credit_balance` and the legacy wrapper `grant_monthly_post_credits_if_due` were read directly. They already reset free credits to two when the Asia/Ulaanbaatar calendar month changes, preserve purchased credits, and consume free credits first. The earlier additive migration is superseded by the split-balance implementation in production.

The reported total of six is split into two free credits and four paid-balance credits. The account has granted App Store Sandbox credit purchases in its ledger; do not infer a monthly accumulation defect from the total, or remove purchased balances based on the screenshot. No persistent balances or payment records were changed during the audit.

`tests/monthly-credit-reset-db-smoke.sql` passed against production using BEGIN/ROLLBACK: previous-month free balances 0/1/2 all reset to 2, paid balance 4 remains 4, repeated calls through both RPC names do not add credits, three skipped months do not accumulate, and spending one free credit does not cause the same month's refresh to replenish it.

Profile UI now displays the separate monthly free and purchased balances, explains that unused free credits do not carry forward, and explains that purchased credits do not expire. This UI requires a new app build/web export. The separately requested DAN allowance of four and discounted Store product integration are still pending; this audit does not activate those pricing changes.
