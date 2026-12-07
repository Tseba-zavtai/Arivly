# Arivly 1.0.3 — DAN benefits

Release date: 2026-12-02.

## Rules

- Phone registration: two free listing credits per Ulaanbaatar calendar month.
- Private DAN identity linked/registered: four per month. Linking DAN during a month adds the difference of two only once, even after some credits were spent.
- Unused monthly credits do not accumulate. Purchased credits do not expire and are consumed after free credits.
- QPay web/Android: 10% off the three credit packs and three Sponsored plans. Pump remains 1,200 MNT for every user.
- iOS: DAN accounts select the six `.dan` product IDs created in App Store Connect. Pump remains the original product at the Store price. Displayed prices come from StoreKit, not hardcoded dollar values.
- Google Play: the same six regular product IDs use the `dan-verified` 10% one-time discount offer. Pump uses the regular purchase option. A missing DAN offer does not silently charge the regular price.

## Store catalog

| Plan | Apple DAN Product ID | Apple configured target | Google offer |
|---|---|---:|---|
| 1 credit | mn.tureestei.app.credit1.dan | USD 0.69 | dan-verified |
| 2 credits | mn.tureestei.app.credit2.dan | USD 1.09 | dan-verified |
| 3 credits | mn.tureestei.app.credit3.dan | USD 1.59 | dan-verified |
| 1 day Sponsored | mn.tureestei.app.sponsor1.dan | USD 0.89 | dan-verified |
| 7 days Sponsored | mn.tureestei.app.sponsor2.dan | USD 4.49 | dan-verified |
| 30 days Sponsored | mn.tureestei.app.sponsor3.dan | USD 13.49 | dan-verified |

Pump has no new DAN SKU or Google offer. Dollar targets are specific storefront settings, not a promise of an exact 10% worldwide Apple discount. Store price points vary.

## Server

Applied `20261202001000_dan_membership_benefits.sql` and corrective `20261202002000_exclude_bump_from_dan_discount.sql`. Deployed `store-purchases`. The server uses private `dan_identities`, not client-editable auth metadata, for eligibility. Prepare rejects unauthorized member purchases before checkout. Signed Apple SKU or Google's server-returned V2 offer ID must match the bound intent. Existing pending QPay invoices retain their original amount. Refund-aware credit lots and idempotent receipt grants cover the new Apple SKUs.

No production payment feature flags were opened by this change. No actual Apple/Google/QPay purchases were made during automated tests.

## Delivery and remaining manual checks

iOS build 70 (`79f9cc29-9120-4e5e-b566-1963afe5ca3f`) finished. EAS submission `b1bc6455-62ee-45c3-8600-adfc8719728a` finished successfully (upload to App Store Connect, not App Review submission). Its iOS Pump already uses the unchanged regular SKU. Android build 28 finished after rebuilding with the final cross-platform Pump exclusion; its AAB signature and existing Play upload certificate fingerprint were verified. Release artifacts are under `output/Arivly-release-1.0.3`. Final web export is `output/arivly-web-1.0.3-dan-20261202`.

The first three Google offers (credit1/2/3) were saved and scheduled for 2026-12-02 07:00 UTC (15:00 Ulaanbaatar). Sponsor 1 was edited to 10% and Save clicked; its final status was not observed before the user stopped UI automation. User is completing Sponsor 1/2/3 manually. Do not create a duplicate offer if `dan-verified` already exists.

Before review: confirm all six Google offers are Active (or test after their scheduled start), test regular versus DAN pricing on physical devices with store test accounts, verify a purchase grants once and restores pending delivery without duplicate payment, and capture the actual discounted iPhone purchase screen for the six Apple review screenshots. Submit the new app version and its six new IAPs together. This work does not submit either app for review automatically.

## Operator test

`tests/dan-membership-db.cjs` exercises real PostgreSQL locally; `tests/dan-membership-live-smoke.sql` runs only inside BEGIN/ROLLBACK against deployed schema. It checks monthly reset/upgrade, exact QPay prices including regular Pump, private helper permissions, DAN SKU grant/replay/refund lots, and Google offer/intent mismatch rejection. `tests/google-member-offer.cjs` checks offer selection and hostile V2 responses. The final 227-test suite, TypeScript check, and production rollback test passed.
