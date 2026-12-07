# Greeting and update audit — 2026-12-07

- Greeting 9775fe68-a774-47ec-b7a6-fd115a6a7c4a remains active until 2026-12-09 00:01:59 UTC (08:01:59 Ulaanbaatar). Public/authenticated reads of every column permitted. No confirmed global server-side suppression.
- Native dismissal is AsyncStorage key announcement-dismissed:<user-or-guest>:<id>; web dismissal uses separate localStorage key tureesly-web-announcement:<id>. Dismissals are not sent to server; historical per-device/per-user dismissals cannot be inferred from view_count. Do not claim all affected phones dismissed it.
- Native and web greeting currently support no action link: no link column and no link onPress. Adding link UI or future dismissal diagnostics requires client changes; actual URL was not provided.
- Both Apple MN public lookup and Google Play public page metadata report 1.0.5. Apple public release date 2026-12-04T18:52:09Z, minimum iOS15.1. Google Play metadata field141 contains 1.0.5 and field146 Dec4 release timestamp.
- Both cached and fresh Apple lookup returned1.0.5 during audit (<1 second). The exact earlier device failure cannot be recreated from server configuration alone.
- Legacy git b178359 is app1.0.1. Its home hardcodes CURRENT_VERSION1.0.0 and checks app_config.min_version. Server value was1.0.0, so this fallback prompt was inactive. Set min_version1.0.5 after verifying both public stores. Current1.0.5 has removed this legacy home gate, so it is not trapped by its old hardcoded constant.
- Legacy prompt opens https://arivly.mn, not a store URL; remote config cannot rewrite that installed code. New StoreUpdatePrompt uses direct Store URLs.
- Current user reports installed1.0.5; no newer public version exists, so an update prompt is not expected on that current version.
- Android Play-native availability also depends on ownership, matching package/signing, higher versionCode and release availability for the account. Do not promise every historic/sideloaded/test client can be changed remotely.
- ios_published_release still records1.0.4/build71. Public lookup verifies1.0.5 but not exact App Store build, so no unverified same-version build marker was published.
- No greeting was republished and no local dismissal was reset. Announcement visibility on an affected device remains unconfirmed without its local state/runtime result; server audit alone cannot prove the checkbox caused it.
