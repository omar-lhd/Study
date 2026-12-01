# Implementation Status

## Package A (foundation, shell, design system) - implemented

- Next.js App Router project, strict TypeScript, Tailwind v4, ESLint, GitHub Actions CI (typecheck, lint, build).
- App Shell with responsive navigation (bottom bar / rail / sidebar).
- Route shells for every major area (see ARCHITECTURE.md). Each is an honest placeholder or empty state.
- Design system primitives: Button, IconButton, Input, Textarea, Select, Tabs, Card/Panel, Badge, StatusDot, Avatar, Dialog, EmptyState, ErrorState, LoadingState/Skeleton, PageHeader, SectionHeader, Toaster (sonner).
- Arabic/English with RTL/LTR, cookie persistence, working language switch.
- Dark default and complete Light theme, working theme switch.
- `.env.example`, manifest, app icon.

Working settings: Language and Appearance only. Every other control or section is labelled as coming later.

## Phase 1 — Identity, Chats and Stories (in progress on `phase-1/identity-chats-stories`)

A connected implementation is available on the Phase 1 branch and Draft PR #2. The current UI pass establishes the Study / Night Desk visual direction (ink-plum, saffron, lilac), an original open-book/orbit mark, Manrope + IBM Plex Sans Arabic typography, and a compact sign-in dialog. Authentication is now app-wide rather than a Chats-only prompt: email OTP login/signup, verified session persistence, private membership gate, and required display-name/username profile setup. Chats no longer presents a separate login form. The cloud inbox also has message search scoped by RLS, Story previous/next navigation and seen/unseen rings, conversation pin/mute controls, and loading skeletons for the Story rail/member list/conversation rows. Uploads validate type/size, show progress, support cancellation, and voice notes have cancel, preview and duration metadata. Profile and group avatars use private member-only Storage paths and 1-hour signed URLs; message/Story media links are also limited to 1 hour and refreshed by the periodic data refresh. The global auth gate prevents signed-out users from entering Home or Chats; the cloud inbox prioritizes conversations, renders Stories as a circular rail, and opens selected threads full-screen on mobile. It includes app-wide Supabase Email OTP login/signup/session handling, profile metadata and membership-gated member discovery, direct/group conversations, persistent messages and operations, private attachments/voice notes, Realtime typing/presence/reconnect, Stories with audience/viewers/reactions/expiry, and in-app notifications. IndexedDB now caches conversation indexes and message history and queues offline text/media messages with stable IDs for app-wide reconnect sync. Ten additive migrations were applied to the verified Supabase project, including member/group avatar Storage policies. Security/RLS checks were performed. Existing local Notes/Story drafts and Sessions remain preserved.

Preview deployment: no fresh deployment for the current branch head; Vercel API rejected deployment creation with the 100-deployments/day quota (retry window reported as 24 hours). The previous READY preview at commit `d49ec1760c30c752c1280c1b1fa0ea1fbde069fa` predates the current UX/avatar work and must not be treated as current. GitHub Actions CI #159 passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` on the current branch head, including app-wide auth, profile setup, IndexedDB outbox/cache and loading skeletons.

Phase 1 is **not accepted yet**: the user-reported OTP failure was traced to the old Chats auth client always sending `create_user: false` (existing-account-only); the new global signup path sends `create_user: true`, but hosted Supabase Auth must also have “Allow new users to sign up” enabled. The current connector cannot change hosted Auth provider settings, so this dashboard configuration remains an external blocker until verified. Activation-code redemption/generator remains deliberately deferred; new accounts stay locked pending approval. Real OTP delivery, approved second-member access, two-account/two-device behavior, live Realtime/Storage, offline retry QA, E2EE, visual responsive/accessibility QA, and Notion/Figma review remain outstanding. Keep PR #2 draft and unmerged until these checks pass.

## Planned (not implemented in Phase 1)

Academic CRUD, study sessions and rooms, XP and achievements, prayer features, calls, homework help, whiteboard, and Capacitor Android build remain future scope. Preserve the full product vision in `PRODUCT_VISION.md`; deferred features are not removed.

## Package A acceptance criteria

Correct branch; existing work preserved; dev server starts; build, typecheck, lint pass; routes render; Arabic and English both work in RTL and LTR; dark default and light complete; responsive at three sizes; tokens only; no secrets; no fake features; docs accurate; nothing pushed to `main`.

## Known limitations and open questions

- Package A's original workspace snapshot was empty and lacked `.git`; the current canonical repository and Phase 1 branch are now verified in GitHub. Historical Package A constraints remain recorded here, but do not describe the current Phase 1 branch.
- Greeting and date use the fixed `Africa/Cairo` zone (`config/app.ts`) until profiles carry a time zone.
- Theme is dark/light only; no "system" option yet.
- The Study / Night Desk brand direction and matching SVG mark are implemented on the Phase 1 branch and await visual review. A fresh preview build is currently blocked by Vercel's deployment API quota (100 deployments/day; retry window reported as 24 hours). The previous READY deployment predates these UI changes. An intermediate build surfaced duplicate locale keys, unsupported Button sizes, a JSX expression closure, and a lint effect/dependency issue; these were corrected, and CI #108 now passes typecheck, lint, and build on the corrected code commit.
- The unit/e2e test setup is not configured.


## User-confirmed corrections (2026-11-24)

- Login/registration belongs at the app entry, before Home and all navigation; no separate Chats login. Email verification is followed by private activation approval, then profile setup and app access.
- Chats must reserve a circular Story rail and member-profile/conversation-list layout with real loading skeletons. Only real approved members appear; no fabricated people or conversations.
- Activation-code generator/redemption is not built in this phase yet. Until it exists, the server-side community membership record is the only approval signal; no public or insecure bypass.
- Offline chat uses IndexedDB cache and durable outbox; cross-device data becomes available after cloud sync. E2EE is explicitly still missing and is a Phase 1 acceptance requirement before describing chats as encrypted end-to-end.

## Invitation code administration (in progress / preview)
- Added a private `/admin/codes` management dashboard and JWT-verified `invite-code-admin` Edge Function.
- Added secure code admin/batch/audit schema and service-role-only management RPCs. The live migration was applied to Supabase project `qoujujwecszmwcabevmv`.
- Bootstrap admin: fixed, verified Supabase Auth UUID `dadf0268-9596-4b5f-b8a0-e38368b7496e`; no public claim route. Confirmed row in `public.code_admins`.
- Reuses `invite_codes` and `redeem_invite(p_code)`; existing membership and redemption behavior retained.
- Preview deployment is running for branch `feature/admin-invitation-code-dashboard`. See `docs/INVITATION_CODE_ADMIN.md` for architecture, security and validation notes.
- Still requires successful preview build and authenticated browser end-to-end verification before merge.

- Latest feature-branch CI passed all steps: typecheck, lint, tests, and production build. Vercel preview is READY.
- Admin access is isolated to `/admin/codes` when the code admin has no group membership; ordinary student routes remain membership-gated.


## Phase 1 completion audit — 2026-11-30 (`feature/study-completion-terra`)

This section supersedes older branch/status labels above where they conflict with the inspected branch. Evidence was collected from the branch tree/source, deployed Supabase project `qoujujwecszmwcabevmv`, its migration ledger, deployed Edge Functions, and current Security Advisor output.

| Area | Audit status | Evidence / gap |
|---|---|---|
| App foundation, Arabic/English, RTL/LTR, themes | COMPLETE (preserved) | Existing App Router shell, locale/theme cookies, design tokens and CI workflow remain in place. |
| Email OTP signup/login | PARTIAL → implementation updated | OTP request/verify helpers already existed but the app gate still used password signup/sign-in and a password-signup Edge Function. The gate now uses email OTP for both modes and a one-time-code verification step. Hosted Auth email template, signup enablement, delivery and redirect allow-list remain UNVERIFIED and require live inbox testing. |
| Session persistence/refresh/logout | PARTIAL | Custom localStorage session persists and refreshes lazily before API requests; no proactive refresh lifecycle or server-cookie session boundary. Cross-tab storage events exist. Validate expiry/revocation and device behavior. |
| Membership / activation | PARTIAL | The UI calls the existing `redeem_invite(p_code)` RPC and handles common failure cases. The live migration ledger contains the canonical Phase 1 schema and invite admin schema. Real user redemption and membership transition remain unverified in this run. |
| Profile | PARTIAL | Signup profile setup enforces client validation and DB username uniqueness. `/profile` remains a planned/guest placeholder; full edit/view/academic privacy controls are not delivered by that page. |
| Chats | PARTIAL / UNVERIFIED | Cloud implementation and schema exist: conversations, members, messages, receipts, reactions, attachments, offline cache/outbox and Realtime channel code. No independent-account/device runtime test was performed. Do not claim E2EE. |
| Stories | PARTIAL / UNVERIFIED | Stories, audience, views, reactions, expiry schema and UI paths exist; private media and cross-account audience enforcement need runtime verification. |
| Notifications | PARTIAL | Persisted notifications cover messages, story reactions and Phase 2 session events. UI refreshes by polling; current preferences are session-start/invitation only. General preferences, mark-all-read, complete deep-link routing and Realtime delivery are not complete. |
| Invitation-code admin | PARTIAL / UNVERIFIED | Dashboard and JWT-verified `invite-code-admin` Edge Function exist; admin UUID allow-list and code tables are isolated. Live authenticated generation/export/revoke/admin-management tests were not run. |
| Settings / focus | PARTIAL | Language and theme persist. Notification preferences cover only session events; account/privacy/sound/devices/focus/DND/group settings are not fully functional. |
| E2EE | MISSING | Message content is stored as plaintext in `public.messages.content`; HTTPS and encryption-at-rest are not E2EE. No device identity/key management or encrypted attachment pipeline exists. |
| Automated validation | UNVERIFIED on this commit | Package scripts define typecheck, lint, unit tests and production build. GitHub Actions had no workflow run for this branch at audit time; no local runtime was available through the connected GitHub interface. |

### Live backend evidence and caveats

- Supabase target verified as `private-study-community` / `qoujujwecszmwcabevmv`, status `ACTIVE_HEALTHY`, PostgreSQL 17.
- The live migration ledger includes Phase 1 identity/chat/story/admin migrations and Phase 2 session migrations through `20261127151514`. The repository branch additionally contains later Phase 3 migration files; do not infer they are applied unless they appear in the live ledger.
- Deployed Edge Functions: `invite-code-admin` (JWT required), `agora-rtc-token` (JWT required), and `instant-password-signup` (JWT verification disabled). The last function is no longer used by the updated app auth gate; it remains deployed and should be reviewed/retired separately after confirming no other client depends on it.
- Security Advisor reports leaked-password protection disabled and 39 authenticated-callable `SECURITY DEFINER` functions. These are findings requiring per-function authorization review; do not blanket-revoke functions that implement guarded RPC operations. The checker does not prove each function is exploitable.
- No database migration was applied during this audit. No production deployment/configuration was changed.

### Change made in this audit

- Commit `4b42c6af1b934ae4342410cd610e4705e45f4de0`: switched the app-wide auth gate from password auth to email OTP request + code verification, including resend/change-email states and localized messaging. This change uses the existing `requestEmailOtp` / `verifyEmailOtp` client functions and does not introduce a second auth system.
- This code change is not yet runtime-verified. Verify the hosted Supabase email OTP template actually includes the token users must enter, `Allow new users to sign up` is enabled if signup is intended, and the production/preview origins are in the Auth redirect allow-list.

### Remaining Phase 1 blockers

1. Verify hosted OTP configuration and successful new/existing-user email delivery and code verification.
2. Test activation redemption with valid, invalid, expired, revoked and already-used codes; verify atomic single-use and membership gating using separate accounts.
3. Complete profile edit/view/privacy and academic profile data access rules.
4. Exercise chat and story flows with two approved accounts and two devices; verify RLS, private Storage, Realtime, outbox retry and duplicate prevention.
5. Finish unified notification preferences, mark-all-read and delivery/navigation behavior.
6. Finish functional account/privacy/focus/DND/device settings or clearly label unsupported controls as deferred.
7. Perform function-by-function SECURITY DEFINER authorization review and confirm the leaked-password protection setting with the project owner.
8. Design E2EE using a reviewed protocol/library, device identity, secure key storage, recovery and attachment encryption; do not represent the existing system as E2EE.
9. Run typecheck, lint, tests and production build on this exact branch commit, then run authenticated browser/device acceptance tests.

**Verdict: PARTIALLY COMPLETE.** The connected foundation is substantial, but the acceptance criteria for live auth, membership, multi-account chat/story behavior, notifications/settings, security review and E2EE have not all been met.


### CI result for the OTP/audit commits (2026-11-30)

- GitHub Actions run #228 (`46462591827`) on commit `e8e7ecaa5a7a067d0be4bb7bed90aab07c3e5024`: dependency install **PASS**; `pnpm typecheck` **PASS**; `pnpm lint` **FAIL** (14 errors, 33 warnings); `pnpm test` **PASS** (21 tests, 6 suites); `pnpm build` **PASS** (Next.js compiled successfully). Overall workflow conclusion: **FAIL** because lint failed.
- The lint errors are `react-hooks/set-state-in-effect` findings in existing home/notifications/planner/study-session components (including `active-session-count.tsx`, `notifications-view.tsx`, `today-view.tsx`, session room/whiteboard/overview/dialog components). The updated `features/auth/app-auth-gate.tsx` had unused-disable warnings only, not lint errors. Do not suppress the rule globally; fix each effect/state lifecycle intentionally.
- The CI workflow now runs tests and build even if lint fails, so a lint regression no longer hides the results of later checks.
- E2EE design and explicit blockers are documented in `docs/E2EE_SECURITY_ARCHITECTURE.md`.


## Phase 1 continuation — dedicated completion branch (2026-11-30)

Work continues on `feature/study-phase1-completion`, created directly from `feature/study-completion-terra` at `c772cd541107f70e79dee2cfd25af196a9028251`. Draft PR #5 targets the source feature branch; it is intentionally not merged.

### Implemented in this continuation

- Fixed the previously reported React effect lifecycle lint failures across the active-session count, notifications, planner, session room, whiteboard, session overview and session-create dialog. Initial loads are deferred or driven by async refreshes/user actions; modal and session state synchronization no longer runs as synchronous effect-body updates.
- Replaced notification-triggered `window.location.href` assignments with Next.js router navigation.
- Replaced the Profile guest placeholder with a cloud-backed profile editor for display name, username and short bio. The authenticated email is shown read-only. Server-rendered profile section navigation remains in the route component to avoid importing server-only translation APIs into a client component.
- Added an inbox “mark all as read” operation scoped to the authenticated recipient and retained optimistic UI with refresh-on-failure.
- Corrected the session-create dialog loading state for open, community change, empty community list and community lookup failure.

### Validation evidence

- CI run #237 (`46472389886`) on commit `e7737fa6ba699b7feed7889ebe76329454817ecf`: dependency install **PASS**, TypeScript **PASS**, ESLint **PASS**, unit tests **PASS**, production build **PASS**.
- Follow-up localization and loading-state refinements were committed after that run; a fresh CI run is required for the exact latest branch head before treating these follow-up edits as validated.
- No Supabase migration, production deployment, or change to `main` was made in this continuation.

### Remaining acceptance gaps

- Profile editing currently covers identity fields only. Academic profile, privacy controls and other profile subsections remain unimplemented placeholders.
- Notifications still expose only the existing session-start/invitation preference fields; the remaining notification categories are visibly marked planned. Delivery is still polling-based, not a completed Realtime notification pipeline.
- Live OTP delivery/configuration, activation-code lifecycle tests, two-account/two-device chat and Story authorization, Storage/RLS checks, offline retry QA, and function-by-function `SECURITY DEFINER` review remain unverified.
- E2EE remains **NOT IMPLEMENTED**. Existing server-readable message content and media must not be described as end-to-end encrypted.


## Phase 2 — Academic system and study sessions (active implementation branch)

The current implementation work is on `feature/study-phase3-integrated-completion`, in draft PR #7 (base: `feature/phase2-academics-sessions`). It has not been merged to `main`.

### Implemented in the current branch

- Private academic subjects with colour, stage and description metadata.
- Subject chapters/units with create, edit and delete; lessons and other planner items can be linked to a subject and chapter.
- Tasks, homework, lessons and exams with persisted due dates, task status, priority, category and reminder time.
- Task status/priority filters, completion/reopen actions, item editing/deletion and completed history.
- In-app reminders while the authenticated app is open; browser notifications are used only when notification permission was already granted. This is not a background push-notification service.
- Private academic goals with create/edit/complete/reopen/delete.
- Academic calendar and weekly schedule views, both driven by persisted planner records.
- Home dashboard now reads real subjects, planner items, goals and study-session data instead of placeholder cards.
- Personal solo sessions have create/schedule/start/pause/resume/finish/cancel/history flows and a dedicated timer/notes/goals room. Personal solo session records remain device-local in this implementation.
- Shared study sessions continue to use the existing authenticated cloud session lifecycle, group membership checks, realtime state, audio-only seats, chat, files, notes and whiteboard.
- Prayer times now use the free AlAdhan API with manual city/country or explicit device-location permission, selectable calculation method, Hijri date and next-prayer countdown. Optional auto-pause is available for personal sessions and for shared sessions from the host device; the shared timer pause is visible to all participants.

### Validation and live-backend state

- GitHub Actions run `46545190865` on commit `d13ee95197e6730ab22b54de729802a447c8b77c`: dependency install, TypeScript, ESLint, unit tests and production build all **PASS**.
- No Vercel deployment is currently recorded for this exact latest commit. Older READY previews predate the latest prayer/session changes and must not be treated as current. Vercel rejected a new preview with HTTP 402 because the free daily deployment allowance (>100 deployments) is exhausted; retry is available after 24 hours. No plan upgrade or paid resource was created.
- The verified Supabase target is `private-study-community` / `qoujujwecszmwcabevmv`. Its live migration ledger currently ends at `20261127151514`; the academic planner foundation and academic-goals migrations in this branch are **not applied**.
- No Supabase migration was applied, no paid project/branch/resource was created, no production deployment was made, and `main` was not changed.

### Remaining Phase 2 acceptance work

- Apply the pending academic planner/goals migrations only after an explicit production-migration approval; until then, academic pages cannot be runtime-verified against the live database.
- Prayer-time auto-pause is device-driven: the host device must remain in the shared room for the shared pause to occur. There is no server-side scheduler or background prayer-pause worker. Calculated times can differ from local mosque timetables; verify the selected city/method and test with the community's local timetable.
- Reminder delivery is foreground/in-app only; reliable background push delivery is not implemented.
- Personal solo sessions are local to one browser/device and do not sync across devices.
- Complete authenticated browser/device checks for academic CRUD, chapter/subject RLS, reminder behavior, solo-session timer recovery, and shared-session behavior with at least two approved accounts.
- Review the UI at mobile and desktop sizes and verify Arabic/English RTL/LTR behavior on the actual preview.

Do not describe Phase 2 as fully accepted until the pending migration decision and the remaining runtime/feature checks are resolved.
