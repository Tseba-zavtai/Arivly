# Registration layout and SMS delivery — 2026-12-03

The historical EasyCall credential returns HTTP 401 (API key rejected) from the provider balance endpoint. No SMS was sent during this diagnostic. The user is generating a replacement and will save it in Supabase Edge Function Secrets as PHONE_OTP_EASYCALL_KEY; leave PHONE_OTP_PEPPER unchanged. Actual delivery remains unverified until this is done.

The phone-otp function now uses the officially documented https://api.easycall.mn host, marks challenges failed on provider network failures, and logs only fixed failure categories without provider response bodies, phone numbers, codes, or keys. Deployed to wrekrjaitokrqydkwgtg on 2026-12-03.

Auth now shows the Arivly wordmark and welcome heading, removes introductory signup copy and the redundant consent hint, stretches the phone field to available width on native/web, and uses equal filled purple phone and DAN verification buttons. The terms acceptance modal is retained. Signup and recovery request SMS before navigating to OTP; a failed send remains on the original screen. The OTP page shows code/password controls and sent-code copy only when it has a valid challenge.

Validation: 18 focused auth, OTP client, and server tests passed. App TypeScript check passed using output/tsconfig-auth-check.json (excluding generated snapshots and Deno-only files). Web export succeeded at output/arivly-web-auth-fix-20261203, including _headers and _redirects. Browser preview could not be completed because the browser connection to the local preview server timed out. Native physical-device visual QA and actual SMS delivery are not claimed.

The existing Android 28 and iOS 70 binaries do not contain these new client layout changes. They need a subsequent native build; changing the provider secret fixes SMS server-side for those existing binaries without rebuilding. No store submission was changed and no new native build was started by this task.
