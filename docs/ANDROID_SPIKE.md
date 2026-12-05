# Android technical spike — findings and boundaries

## Baseline

- Repository: `omar-lhd/Study`
- Branch: `feature/android-capacitor-spike`
- Baseline commit: `8e6e73d952c668f04cf377814903c2b0b61f1f05`
- The Android workflow is deliberately manual. It requires an HTTPS deployment URL supplied at dispatch time; it does not assume or modify a production URL.

## Next.js runtime audit (repository tree at baseline)

The app is an App Router application on Next.js 16.4.6 / React 19.3.1. The root layout is an async Server Component and calls `getLocale()` and `getTheme()`. Both call `cookies()` from `next/headers` in `lib/preferences/server.ts`; `app/manifest.ts` also reads the locale cookie. `lib/preferences/actions.ts` exports two `'use server'` Server Actions that write the locale and theme cookies. These require a live Next.js server runtime and request cookie context.

The route tree contains route pages and layouts, but no App Router `route.ts` Route Handlers were present in the inspected tree. The app layout composes a client-side auth gate and the app shell. Supabase auth is currently implemented in browser code: `lib/chats/cloud-client.ts` persists access and refresh tokens in `localStorage`, refreshes them through Supabase Auth REST, and sends authenticated requests from the client. This is not a Next.js cookie-backed Supabase SSR session. The existing session therefore depends on the WebView's persistent origin storage; it must be validated across app restarts and app updates on a real device.

The source also uses `next/font/google`, App Router metadata, dynamic route segments, and server-rendered preferences. Static export is not a safe compatibility assumption. Server Actions and cookie-dependent Server Components are not converted into static files by Capacitor. A pure `output: export` build would require an architectural rewrite and would risk breaking web behavior.

## Architecture assessment

1. **Static export + Capacitor:** rejected for this spike. It cannot preserve the current cookie-reading Server Components / Server Actions and would require moving those responsibilities to a client/API boundary.
2. **Capacitor with an embedded static bundle:** rejected for the same reason; packaging a static Next export does not supply a Next server runtime.
3. **Capacitor native Android shell + hosted Next.js origin:** selected for the technical spike only. It retains the existing Next.js server, cookies, Server Actions, dynamic routes and Supabase configuration while adding a native bridge for future Android APIs. This is more than a bare WebView only when native plugins and lifecycle integration are actually wired and tested. The current workflow builds a native Capacitor container and installs the camera/filesystem/push/status-bar/splash/keyboard plugin packages.
4. **Final release architecture:** not approved yet. A remote origin configured through Capacitor's `server.url` makes the APK dependent on network availability, deployment uptime, domain stability, CSP/CORS, deep-link/auth redirect configuration and compatibility between native shell and web deployment. Capacitor documents this setting primarily as a live-reload/development mechanism. The spike intentionally makes that dependency explicit rather than presenting it as a production-ready offline app. Before release, decide between a supported remote-web shell with a stable app origin and robust offline/error/update behavior, or a separately hosted API/backend plus a locally bundled native frontend. Do not move Next server-only features into a static export without a dedicated migration plan.

## Native behavior and current limitations

The workflow accepts an HTTPS URL at manual dispatch, generates a Capacitor Android project, applies Nafas app ID/name, derives launcher/splash artwork from `app/icon.svg`, syncs the native plugin packages, and builds a debug APK. The generated Android project and APK are uploaded as a GitHub Actions artifact.

The current source does not yet call Capacitor Camera, Filesystem, Push Notifications, App, StatusBar, SplashScreen or Keyboard APIs. Installing the plugins is not proof that those flows work. Browser file inputs may open Android's document picker, but camera capture, gallery selection, upload/display, notification permission/token registration and deep-link callbacks require explicit application wiring and device tests. No such test is claimed by this spike workflow.

The current Supabase session is stored in WebView `localStorage`. It should remain associated with the same HTTPS origin across app restarts, but this has not yet been verified on an emulator/device. A custom scheme or a change of hostname would create a different storage origin and should not be used casually.

## Test status

- Repository/tree and server-runtime source inspection: performed at the stated baseline.
- Android SDK build: delegated to the committed GitHub Actions workflow; not yet run.
- APK installation / emulator / physical-device test: not performed.
- Login persistence, camera/gallery, image upload/display, push permission/token: not performed.
- Production / Supabase configuration: unchanged.

## Running the build

Open the repository's Actions tab, choose **Android APK Spike**, select **Run workflow** on `feature/android-capacitor-spike`, and supply the HTTPS Nafas deployment URL. The URL must be an existing deployment that serves the complete Next.js app (not a static export). On successful completion, download the `nafas-android-debug-<run number>` artifact. It contains `app-debug.apk` and the generated Android project.

This workflow is a diagnostic build only. It does not establish production readiness or successful native feature integration.
