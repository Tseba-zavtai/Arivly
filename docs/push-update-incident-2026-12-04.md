# Push and update incident — 2026-12-04

## Observed push delivery

The user tested two iOS phones, with account 86046123 sending toward 89839918. A single explicit diagnostic notification to 89839918 was rejected immediately by Expo: InvalidCredentials, unable to retrieve FCM server key. One diagnostic to 86046123 returned an accepted ticket and a subsequent ok receipt. The user independently confirmed seeing that notification on 86046123. EAS APNs key metadata is associated with the correct app/team; no key was changed. EAS Android app credentials have neither legacy FCM nor FCM V1 configured. Do not rotate working APNs credentials based on the FCM error.

89839918's actual iPhone is unavailable for inspection. Its sole stored token returned the FCM error despite the user describing an iPhone. Physical re-registration on that device and a fresh real rental request remain necessary. There are no persisted rental requests for that account, and no recent rental notification rows from the described test. Do not claim both-phone delivery is fixed. No real rentals were created or modified by this incident investigation. The temporary local token query result was overwritten after diagnostics.

Live worker and cron are active. The durable queue had one old failed InvalidCredentials row from 2026-11-23, no recent rows. Production rollback QA verified notification enqueue, token routing, leases, duplicate-claim prevention and access restrictions; all fixtures rolled back, no extra push sent.

## Code/backend changes

- Client push registration retries after 30 seconds when permission is granted but token retrieval or save fails. Denied permission is not repeatedly requested by the retry.
- Device registration now records platform, app version and build via an authenticated, ownership-preserving RPC. Migration 20261204000000 applied and recorded; existing clients keep their old RPC.
- Apple lookup at the exact cached URL returned 1.0.3 while a fresh query returned public 1.0.4. Client now cache-busts and also checks ios_published_release in app_config.
- The published-release marker is explicitly limited to public version 1.0.4 build 71, minimum iOS 15.1, confirmed via public Apple lookup. Never set it to an unreleased/TestFlight-only binary. Update this metadata only after a new build is publicly downloadable.
- Same-version build comparison is supported against that published marker. Store distribution still requires a valid downloadable release; the app cannot detect arbitrary source edits before a build is distributed.
- Failed update checks retry after 30 seconds instead of suppressing checks for 15 minutes. Removed the duplicate home-page gate that hardcoded 1.0.0 and linked to the website.

232 local tests, TypeScript and live rollback QA passed. Android's native Play update availability mechanism is unchanged. No new native builds were produced after these edits; iOS 71 / Android 29 do not contain these client fixes.

## Remaining

1. Open native Arivly on the iPhone signed into 89839918, confirm its profile and re-register its token; send a fresh real rental request and examine tickets/receipts.
2. Configure the correct Firebase tureesly project's FCM V1 service account in EAS for Android delivery. No suitable local credential was found; never reuse unrelated Play billing credentials or put service-account private keys in app code.
3. Package the client fixes into the next native releases and test an older installed build before installing the new version.

## Platform/auth routing matrix — follow-up

Added tests/push-platform-auth-matrix.cjs using the actual notification/queue SQL triggers in isolated PostgreSQL (PGlite). Four user categories (Android DAN, Android phone, iOS DAN, iOS phone), with distinct accounts for same-category cases, exercise all 16 sender/recipient category pairs. Each asserts request notification to owner, approval notification back to requester, exact token/URL, and no duplicates on unchanged status: 32 correctly queued deliveries. This tests backend addressing; platform/auth labels do not change the SQL routing. It does not establish actual APNs/FCM delivery on physical devices. The matrix + worker + update test run passes all 15 tests. Android update detection uses native Google Play update availability/versionCode independently of the signup method; missing FCM credentials remain a separate Android delivery blocker.

## FCM V1 configured — 2026-12-04

The user generated a Firebase service-account key and saved output/tureesly-firebase-adminsdk-fbsvc-3e6547d2c9.json. Validated type=service_account, project=tureesly, project match with google-services.json, and Google OAuth acceptance using the firebase.messaging scope. Uploaded with official EAS credential APIs and assigned only as FCM V1 for mn.tureestei.app in @tsebalkhagva/tureestei1. Read-back confirms fcmV1Configured=true; signing and submission credentials were not changed. Private key content was neither printed nor committed (output is gitignored).

One authorized diagnostic push to 89839918, previously rejected with missing FCM credentials, now returns an accepted Expo ticket 01a23e96-2e91-7053-96d3-41dc7518f5d0. Physical-device receipt still requires confirmation. No real rental request was created. No native rebuild is needed solely for this server-side FCM credential assignment; client retry/update changes still require a future build.

## Rental lifecycle follow-up — 2026-12-04

Confirmed production queue contained request/approval/completed events, but the status trigger omitted handover_requested, in_rent and paid. Added these events with the correct counterparty recipient, plus participant-validated review notifications. Applied and recorded migration 20261204001000 on production. No historical notifications were backfilled.

Extended the actual SQL/PGlite platform/auth matrix: 16 pairings, 128 addressed notifications through request, approval, handover, rental start, return, completion and both reviews. Unchanged status creates no extra notification and outsider reviews cannot notify. Relevant push/update suite: 19 passing; TypeScript check passed.

Client changes, awaiting next native build: return goes directly to review; completion confirmation has only “Дуусгаад үнэлгээ өгөх”; successful review shows “Баярлалаа!” then replaces navigation with home after 1.2 seconds. Failed review saves remain on form. Physical end-to-end retest still required; SQL routing tests do not prove device display.

## Tap routing and badges — 2026-12-04 follow-up

Production inspection confirmed notifications had only a recipient SELECT policy (no UPDATE policy) and were absent from supabase_realtime. This prevented read acknowledgement and live unread refresh. Applied migration 20261204002000: recipient-only UPDATE policy, authenticated UPDATE(is_read) only, no content/recipient editing; added notifications to realtime publication. Production metadata verified policy and publication.

Worker now adds the authoritative unread rental_request + rental_status count as Expo badge and recipient userId alongside the request URL. Deployed rental-push-worker with existing unauthenticated wakeup-only contract unchanged.

Client fixes packaged in 1.0.5 iOS73 / Android31: queue notification taps through cold launch/auth hydration; use explicit tabs route; deduplicate responses; reject external routes and other-account targets; put referenced request first with highlight/scroll; count all unread rental stages and reviews; acknowledge visible notifications only up to list-load time; sync OS badge from server count; refresh from realtime, push receipt, foreground and 30-second foreground fallback; preserve OS badge on failed initial fetch; avoid stale count response overwriting a newer response. Android channel showBadge and iOS foreground shouldSetBadge enabled.

TypeScript passed. Final suite 239 passing, including actual native observer cold/warm response harness, SQL read access isolation, 16 platform/auth pairings with 128 queued rental/review events, worker badge payload and receipt/retry behavior. These automated checks do not substitute for physical cold/background/foreground notification tests on release builds; no physical-phone tap or launcher badge result is claimed.

Older build72/30 is superseded for review by build73/31. STORE_PURCHASES_ENABLED remains true. Published-version marker remains public 1.0.4 build71 until 1.0.5 is actually publicly available.

Additional verified edge case: a genuine handover rejection/resubmission must generate another push, even when its title repeats. Migration 20261204003000 restricts legacy duplicate-title suppression to initial rental_request notifications; status changes already reject unchanged state at the source. Applied and recorded production migration; SQL matrix additionally verifies 4 repeated transitions queue and an unchanged state does not.

Production rollback check for read policy succeeded for one own notification, denied editing title, and exposed zero foreign-recipient notifications. No notification read state was committed by the test.
