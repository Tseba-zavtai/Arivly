# Phone OTP registration — 2026-12-02

Registration now offers phone/SMS first, with DAN registration as the secondary option. Phone signup requires accepting the existing terms, verifying a six-digit SMS code, and setting a password. SMS password recovery is available beside the existing DAN recovery route. Existing phone/password login is unchanged.

The `phone-otp` Edge Function holds the EasyCall credential and OTP pepper as server secrets. Neither is included in the client. Challenges store hashes, expire after five minutes, allow five incorrect attempts, and enforce a 60-second resend delay plus hourly phone/IP/global budgets. OTP registration creates the regular profile and contact record without a DAN verification badge. Retrying a completed operation does not overwrite the password or grant duplicate credits. Reopening the OTP page resumes an unexpired challenge without sending another SMS; local storage contains no OTP or password.

Backend migration: `20261202000000_phone_otp_registration.sql`. It and the Edge Function were deployed to the linked production project. The database smoke test uses a transaction that rolls back every fixture; it sends no SMS and does not reset the database.

Validation: 213 existing/backend tests passed, three additional client challenge-cache tests passed, TypeScript check passed, and the database smoke test passed against the deployed schema. Actual EasyCall delivery, account balance/key validity, and registration on physical iOS/Android devices still require a real SMS test. No real SMS was sent during automated checks.

Web export destination: `output/arivly-web-phone-otp-20261202`. Upload its contents as the Cloudflare Pages deployment. Existing installed native apps require a new Android/iOS build to receive the registration screen changes; deploying the backend alone does not change their UI.

The reused historical EasyCall key was previously present in repository history. Rotate it with the provider when practical and replace only the server secret `PHONE_OTP_EASYCALL_KEY`. Do not put the replacement in app configuration or commit it. The global budget is deliberately 50 SMS requests/hour for the initial rollout; monitor delivery and adjust deliberately before a larger launch.
