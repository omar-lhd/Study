# Nafas Android Local Runtime — Migration Plan

## Goal

Deliver an installable Android application whose primary UI assets are packaged locally in the APK. The app must not use Capacitor `server.url` to load its primary UI from Vercel. Supabase remains the remote backend for authentication and synchronized user data.

This is a migration of the existing Nafas app, not a rewrite from scratch. Preserve the current web application and its production behavior while the Android path is developed independently.

## Repository baseline

- Repository: `omar-lhd/Study`
- Baseline commit: `8e6e73d952c668f04cf377814903c2b0b61f1f05`
- Work branch: `feature/android-local-runtime`
- The previous spike branch `feature/android-capacitor-spike` is intentionally not used as the implementation base. Its workflow configures Capacitor `server.url` and requires a hosted Next.js URL; that does not meet the local-runtime requirement.
- Do not merge to `main`, change Production, or apply Supabase migrations as part of this migration without a separately reviewed and approved change.

## Verified compatibility blockers in the current source

1. The project is Next.js 16 App Router / React 19. The root `app/layout.tsx` is an async Server Component and calls `getLocale()` and `getTheme()`.
2. `lib/preferences/server.ts` imports `server-only` and reads `cookies()` from `next/headers`.
3. `lib/preferences/actions.ts` exports Server Actions that write locale and theme cookies.
4. `app/manifest.ts` reads the locale cookie at request time.
5. The project uses `next/font/google` in the root layout.
6. Supabase authentication is currently browser-side and persists its session in `window.localStorage` under `psc:supabase-auth:v1`. This is independent of Next.js cookie auth and must be preserved or migrated deliberately.
7. There is no `capacitor.config.ts` or `capacitor.config.json` in the inspected baseline.

Consequently, simply setting `output: 'export'`, pointing Capacitor `webDir` at a Next.js export, or copying the current spike workflow will not produce a working local bundle. The cookie-dependent Server Components and Server Actions need to be moved behind an explicit client-compatible preference boundary or replaced with a local persistence implementation. Any changes must preserve the existing web deployment behavior.

## Target architecture

- Android package: Capacitor Android container with locally bundled web assets as the UI runtime (not a remote `server.url`).
- Backend: existing Supabase project and APIs for accounts, chat, XP, study sessions, and synchronized data.
- Local device capabilities: integrate Capacitor native plugins only where actual Nafas flows need them; installing a plugin is not considered implementation.
- Updates:
  - Backend/data changes remain server-side and do not require an APK update.
  - Web UI/runtime updates may be delivered through a separately selected, signed and rollback-capable Live Update service only after compatibility, security, and provider terms are verified.
  - Native Android code, permissions, plugin, or SDK changes require a newly signed APK.
- Offline behavior: define explicit offline states and cache only appropriate non-sensitive assets/data. Do not claim full offline functionality until implemented and tested.

## Implementation sequence and acceptance gates

### Gate 0 — Baseline protection
- Keep this work on `feature/android-local-runtime`.
- Do not modify `main`, the XP branch, the previous spike branch, Supabase production schema/settings, or Vercel production settings.
- Record all source changes and test results in commits.

### Gate 1 — Decouple request-only preferences
- Trace all imports/usages of `getLocale`, `getTheme`, `setLocaleAction`, and `setThemeAction`.
- Introduce a preference interface that works in both web and packaged Android contexts.
- Preserve initial locale/theme rendering and persistence on the existing web app.
- Remove Android bundle dependence on `next/headers`, Server Actions, and request-time cookies.
- Replace request-dependent manifest behavior with a static or otherwise bundle-compatible manifest for Android, without regressing web metadata.
- Verify Arabic/English direction, theme persistence, hydration, and refresh behavior.

### Gate 2 — Prove a local Next.js-compatible frontend build
- Audit every server-only import, Server Component, Server Action, dynamic route, runtime API, and asset/font dependency.
- Do not assume that changing one Next.js config flag is sufficient.
- Produce a build whose generated UI assets are packaged locally and whose routes work on Android.
- If the current app cannot be exported safely without broad changes, stop and present the smallest viable alternative architecture before making a destructive rewrite.
- Run the existing typecheck, lint, tests, and production build; add Android-specific route and preference tests.

### Gate 3 — Capacitor local bundle
- Add a committed Capacitor configuration with a local `webDir`.
- Do not set `server.url`.
- Generate and commit/reproducibly build the Android project.
- Verify app launch with network disabled after installation (shell and local UI must load; remote data may show a clear offline state).
- Verify Android back navigation, safe areas, keyboard behavior, app lifecycle, and deep links as applicable.

### Gate 4 — Backend and device flows
- Verify Supabase sign-in, session persistence across app restarts, token refresh, sign-out, and account isolation.
- Verify camera/gallery selection, actual image preview, upload, and download/display.
- Verify notification permission/token registration and delivery only after the relevant flows are implemented.
- Never expose service-role keys in the app bundle; only public client configuration may be shipped.

### Gate 5 — Update delivery
- Select a Live Update provider/service only after checking current Capacitor compatibility, signed-bundle validation, staged rollout, rollback, version pinning, and provider pricing/requirements.
- Demonstrate a UI-only update arriving without rebuilding the APK.
- Demonstrate that a native plugin/permission change is correctly classified as requiring a new APK.
- Keep the installed native shell compatible with the delivered web bundle; reject incompatible updates.

### Gate 6 — Release APK
- Establish a stable application ID and protect the release signing key outside the repository.
- Build a signed release APK and verify upgrade installation over the previous signed build without uninstalling or losing app data.
- Test on a real Android device before calling the release usable.
- Publish artifacts only after all required checks pass.

## Non-negotiable constraints

- Never use `server.url` as the production UI source for the target architecture.
- Never claim a native capability works merely because its package is installed.
- Never change Supabase production data/schema or Vercel production settings during the local-runtime migration without explicit review.
- Never commit secrets, signing keys, service-role keys, or private credentials.
- Never label a debug APK as a release APK.
- Report verified implementation, failed checks, and untested areas separately.
