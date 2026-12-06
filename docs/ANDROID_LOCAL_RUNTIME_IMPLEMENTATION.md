# Android Local Runtime — Implementation Record

## Repository boundary
- Repository: `omar-lhd/Study`
- Branch: `feature/android-local-runtime`
- Required base: `8e6e73d952c668f04cf377814903c2b0b61f1f05`
- Initial branch head inspected before implementation: `755e31f5a2eb804663f3672549d77cd161bdb1cd`, whose parent is the required base.
- No changes are made to `main`, Production, Supabase schema/data, or the XP implementation branch.

## Local-runtime implementation in this commit
- Android build mode is opt-in through `NAFAS_ANDROID_EXPORT=1`; the normal Next.js web build remains a server build.
- The Android build uses Next.js static export into `out/`, with Next Image optimization disabled only for that export.
- Request-time preference reads and Server Actions were removed from the shared preference boundary. Locale/theme are persisted in first-party cookies and local storage on the client, so the same frontend works in the hosted app and the packaged app. Server-generated metadata falls back to Arabic until hydration.
- The App Shell and brand now consume the client preference context so Arabic/English labels and direction update without a server refresh.
- The runtime-dependent `/study/sessions/[id]` route was replaced by the exportable `/study/session?id=<id>` route. Existing personal/shared session cards, creation flows and notification links are updated to use it.
- The retired dynamic profile subroute page was removed; unknown nested profile paths naturally 404 in both web and static builds.
- The Android build uses Capacitor's local `out` web directory. `capacitor.config.json` contains no `server.url`.
- The workflow installs Capacitor 8.6.3, generates the Android project, Nafas launcher/splash resources, configures splash/status-bar/keyboard plugins, builds a Debug APK, runs an Android Emulator launch/offline UI smoke check, and uploads the APK plus generated Android project source.

## Existing architecture findings
- Next.js 16 App Router pages are predominantly Server Components wrapping client feature components.
- The root layout previously depended on `next/headers.cookies()`; preference Server Actions wrote the same cookies.
- No middleware/proxy or App Router Route Handler files were present in the inspected repository tree.
- Dynamic section routes already expose static params. The arbitrary study-session ID route did not, so it had to become a query-string route for export.
- Supabase auth remains the existing browser client flow. Its access/refresh token session remains stored under the existing `psc:supabase-auth:v1` LocalStorage key; the app does not introduce a second identity system or privileged credentials.
- OTP redirects omit the local Capacitor origin (`https://localhost`) so the in-app OTP entry flow does not require adding a localhost redirect URI to Supabase Auth settings.

## Explicit limitations — not marked complete
- No Android SDK or emulator is available in the editing environment. The committed GitHub Actions workflow is the execution environment for APK compilation and emulator smoke checks; until that workflow completes successfully, no APK build or device test is claimed.
- Camera, gallery, video, document selection, image upload/display, voice recording, push token registration/delivery, notification channels, deep links, haptics and Android lifecycle callbacks have not been validated as native Capacitor flows. Existing HTML file inputs, MediaRecorder and browser notifications are not equivalent to native plugin acceptance.
- Splash Screen, Status Bar and Keyboard plugin configuration is included; runtime behavior still depends on the Android build/emulator run.
- Live Updates are not enabled. A candidate is Capawesome Live Update for Capacitor 8 with signed bundles, compatibility restrictions and rollback; production use still requires a protected signing key, provider/hosting decision, version policy and end-to-end device test. Native/plugin/permission changes still require a new APK.
- A signed release APK cannot be produced without an externally managed Android signing key. The workflow intentionally produces a Debug APK only.
- The Android workflow uses the existing Supabase project URL and its `sb_publishable_` public client key as build-time configuration. This key is intentionally public and is not a service-role/secret key. The workflow probes the Auth health endpoint; account sign-in, profile, database, Realtime and Storage flows still require an actual test account and are not claimed as tested.

## Verification status
The workflow is designed to run typecheck, lint, existing unit tests, static Android build, Capacitor sync, Gradle Debug compilation, emulator launch and an offline-shell smoke test. Results must be read from the actual Actions run. The presence of this workflow is not evidence that those tests passed.
