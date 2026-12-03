# Nafas — Implementation Status

This is a code-state report, not final acceptance. A passing build does not prove hosted Supabase behavior, multi-account Realtime, provider audio or device-level functionality. See NAFAS_ACCEPTANCE_MATRIX.md for the working acceptance record.

Latest verified branch HEAD: c597cad9f487ef0eda8ae6208888090981be104d (`nafas/safe-preview-completion`), based on `main` at `4b065c3ff97fb0fcc037df23f3d5a3c61df1e54a`.

## Implemented in the current branch

### Application shell, identity and access
- Next.js App Router, TypeScript, responsive shell, Arabic/English RTL/LTR, dark/light themes and Nafas electric-indigo tokens.
- Supabase email OTP authentication, activation-code gate, profile setup and approved-community membership checks.
- Protected admin invitation-code management and server-side Edge Function authorization.
- Profile editing, member discovery and community-scoped relationships.

### Chats, Stories and social
- Cloud-backed direct/group conversations, persistent message history, replies, forwarding, editing, deletion, reactions, pin/mute, search, client-acknowledged delivery receipts, incoming-message read receipts, attachments and voice-note paths.
- Realtime typing/presence and message updates with polling fallback and IndexedDB offline cache/outbox.
- Stories support text/images, community or selected-member audience, viewers, seen state, reactions, expiry and owner-only deletion. The composer supports touch drawing over a 9:16 image preview and uploads a flattened crop matching the preview.
- Study Bond invitation/accept/end lifecycle with pair-scoped RLS and Realtime refresh.
- Team create/discovery/join and challenge create/join connected to database RPCs and scoped to approved members of shared communities.

### Study and academic workflow
- Academic subjects, stages, descriptions, chapters, lessons, tasks, homework, exams, calendar, weekly schedule and goals.
- Personal solo sessions preserve timer/goals/notes/history in an account-scoped local cache and sync to the authenticated account through an idempotent, timestamp-ordered Supabase RPC when the additive migration is applied. Device focus/status remains local. Legacy unscoped local sessions are not auto-assigned to an account.
- Shared sessions are Supabase-backed with invitations, participant roles, join/leave, shared timer, attendance intervals, goals/notes, chat/events, pause/time-change voting, speaker seats and collaborative whiteboard.
- Shared prayer times are synchronized by the host to a server-owned 48-hour schedule. A pg_cron job pauses the shared timer and writes a session event without requiring the host browser to remain connected. Personal auto-pause remains device-local.

### Settings
- Sound tone/volume, device notification opt-in and device label, timed focus mode with notification suppression, and default group-session access are persisted. Sound and group defaults sync through profile metadata; device and focus preferences remain browser-local. New in-app notifications respect sound and focus preferences. Devices can opt into a privacy-scoped Web Push subscription.

### Progress and notifications
- Private server-calculated XP/streak summary UI, with the required 48-hour cycle displayed.
- Progression rule configuration is read-only to authenticated clients; clients cannot enable or alter reward values. The repository migration defines a bounded group-study economy: 15 XP after 15 verified attendance minutes, at most three awards per rolling 24 hours, 48-hour streak progression, ten profile levels, five ranks, achievement awards, one-time XP-priced profile rewards, and Study Bond XP/missions/upgrades.
- In-app notifications persist unread/read state; message/Story/session, challenge-completion, XP-award and private study-goal completion events create recipient-scoped notifications. The inbox subscribes to Realtime with polling fallback.
- Team/challenge participation is persisted; challenge scoring/rewards remain disabled because no challenge-specific eligibility rules are defined.

## Known limitations — do not describe these as complete

- The new progression economy migration is repository-only. It enables group participation rewards at 15 XP per verified 15-minute session, capped at three awards per rolling 24 hours, and the 48-hour streak. Levels/ranks, achievements, one-time profile reward claims/equipping, and Study Bond shared XP/missions/upgrades are implemented in repository code and tested on a disposable database. They are not active on the canonical hosted project until its migrations are safely applied.
- Individual solo sessions now have account-scoped cross-device persistence in the repository, but the migration is not hosted. Solo XP remains intentionally disabled until timer start/pause/resume/completion are server-authoritative; client-provided elapsed time is not trusted for rewards.
- Web Push repository infrastructure is present: private per-user subscription storage, service worker, push Edge Function, and best-effort database dispatch hook. Delivery requires the owner to deploy the Edge Function and configure VAPID secrets plus Vault secrets `nafas_push_function_url` and `nafas_push_dispatch_secret`. No keys or secrets are committed.
- Voice-only Agora audio requires provider credentials/account eligibility and real Android device acceptance. No audio quality, latency, echo or multi-device reliability claim is made.
- Whiteboard persistence and authorization are automated; touch/stylus, conflict resolution and multi-device reconnect still need real-device acceptance.
- Stories support drawing on images; story audio recording, advanced filters and post-publication editing are not implemented.
- No end-to-end encryption (E2EE).
- No Android APK/Capacitor package has been built and tested.
- The canonical hosted Supabase project has not been migrated. The Vercel Git integration automatically created a Production-target deployment for `main` commit `4b065c3`; no manual Production deployment or Production configuration change was requested. Further work was moved to `nafas/safe-preview-completion` to avoid triggering additional Production deployments. A Preview deployment is available for that branch.

## Verification

- GitHub Actions run #546 passed TypeScript, ESLint, unit tests, production build, all tracked migrations on a disposable local Supabase stack, 20 pgTAP files / 256 assertions and database schema lint.
- Regression coverage also includes invitation-code single-use/expiry/revocation, Study Bond invitations, team/challenge authorization, progression rule access/private summaries/48-hour cycle, goal/challenge/XP notifications, direct chat/Story audience isolation, server prayer scheduling, stale attendance cleanup, group-session lifecycle/voting, speaker seats, whiteboard access and RLS initplan policy semantics.
- The repository contains 60 migration files while the hosted Supabase project reports 45 applied versions; 15 repository migrations remain unapplied. No production migration or production data change has been made.
- No production data or hosted schema was changed. Hosted Supabase reports no critical advisor issues; warning-class SECURITY DEFINER/disabled leaked-password-protection findings remain. The branch includes performance-only RLS initplan fixes; hosted configuration and schema remain untouched.

## Completion gate

Nafas is not ready for final acceptance until the 15 pending migrations are validated/applied in a non-production hosted project, Push secrets/function deployment are configured, solo server-authoritative timer rewards are implemented, and the multi-account / Android / audio / touch / reconnect acceptance items in the matrix pass.
