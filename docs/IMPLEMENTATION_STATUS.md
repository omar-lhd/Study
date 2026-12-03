# Nafas — Implementation Status

This is a code-state report, not final acceptance. A passing build does not prove hosted Supabase behavior, multi-account Realtime, provider audio or device-level functionality. See NAFAS_ACCEPTANCE_MATRIX.md for the working acceptance record.

Latest verified HEAD: f32bd4f895cf1dc4c4058e5ec90727f50c7f8326 (46 commits ahead of the supplied baseline; 0 behind).

## Implemented in the current branch

### Application shell, identity and access
- Next.js App Router, TypeScript, responsive shell, Arabic/English RTL/LTR, dark/light themes and Nafas electric-indigo tokens.
- Supabase email OTP authentication, activation-code gate, profile setup and approved-community membership checks.
- Protected admin invitation-code management and server-side Edge Function authorization.
- Profile editing, member discovery and community-scoped relationships.

### Chats, Stories and social
- Cloud-backed direct/group conversations, persistent message history, replies, forwarding, editing, deletion, reactions, pin/mute, search, client-acknowledged delivery receipts, incoming-message read receipts, attachments and voice-note paths.
- Realtime typing/presence and message updates with polling fallback and IndexedDB offline cache/outbox.
- Stories support text/images, community or selected-member audience, viewers, seen state, reactions, expiry and owner-only deletion.
- Study Bond invitation/accept/end lifecycle with pair-scoped RLS and Realtime refresh.
- Team create/discovery/join and challenge create/join connected to database RPCs and scoped to approved members of shared communities.

### Study and academic workflow
- Academic subjects, stages, descriptions, chapters, lessons, tasks, homework, exams, calendar, weekly schedule and goals.
- Personal solo sessions preserve timer/goals/notes/history in an account-scoped local cache and sync to the authenticated account through an idempotent, timestamp-ordered Supabase RPC when the additive migration is applied. Device focus/status remains local.
- Shared sessions are Supabase-backed with invitations, participant roles, join/leave, shared timer, attendance intervals, goals/notes, chat/events, pause/time-change voting, speaker seats and collaborative whiteboard.
- Shared prayer times are synchronized by the host to a server-owned 48-hour schedule. A pg_cron job pauses the shared timer and writes a session event without requiring the host browser to remain connected. Personal auto-pause remains device-local.

### Settings
- Sound tone/volume, device notification opt-in and device label, timed focus mode with notification suppression, and default group-session access are persisted. Sound and group defaults sync through profile metadata; device and focus preferences remain browser-local. New in-app notifications respect sound and focus preferences.

### Progress and notifications
- Private server-calculated XP/streak summary UI, with the required 48-hour cycle displayed.
- Progression rule configuration is read-only to authenticated clients; clients cannot enable or alter reward values.
- In-app notifications persist unread/read state; message/Story/session, challenge-completion, XP-award and private study-goal completion events create recipient-scoped notifications. The inbox subscribes to Realtime with polling fallback.
- Team/challenge participation is persisted; scoring and rewards remain disabled because approved rule values/thresholds are not present.

## Known limitations — do not describe these as complete

- The server-side group-session XP/streak engine is implemented and tested, including a 48-hour cycle, idempotent source events and notification delivery. All seeded reward rules remain disabled because approved qualifying thresholds and points are absent; individual solo sessions remain local-only and do not feed this server ledger. Level/rank thresholds, shared-mission progression and reward claims remain disabled. The UI does not fabricate point values or levels.
- The repository now contains account-scoped personal-session cloud sync and an additive RLS/RPC migration. The canonical hosted project has not applied it yet, so hosted sessions continue to use the account-scoped local fallback until the owner validates/applies that migration in a non-production environment. Legacy unscoped local sessions are deliberately not auto-assigned to a user account, to avoid cross-account disclosure.
- No service-worker Web Push delivery or general server-side reminder scheduler. In-app reminders require the app to be open; browser notifications require permission and the app's notification polling/realtime path.
- Voice-only Agora audio requires provider credentials/account eligibility and real Android device acceptance. No audio quality, latency, echo or multi-device reliability claim is made.
- Whiteboard persistence and authorization are automated; touch/stylus, conflict resolution and multi-device reconnect still need real-device acceptance.
- No end-to-end encryption (E2EE).
- No Android APK/Capacitor package has been built and tested.
- No production deployment, hosted Supabase migration or main merge has been performed. Preview deployments remain disabled.

## Verification

- GitHub Actions run #520 passed TypeScript, ESLint, unit tests, production build, all tracked migrations on a disposable local Supabase stack, 17 pgTAP files / 238 assertions and database schema lint.
- Regression coverage also includes invitation-code single-use/expiry/revocation, Study Bond invitations, team/challenge authorization, progression rule access/private summaries/48-hour cycle, goal/challenge/XP notifications, direct chat/Story audience isolation, server prayer scheduling, stale attendance cleanup, group-session lifecycle/voting, speaker seats, whiteboard access and RLS initplan policy semantics.
- The repository contains 58 migration files while the hosted Supabase project reports 45 applied versions; 13 repository migrations remain unapplied. No production migration or production data change has been made.
- No production data was changed. Hosted Supabase reports no critical advisor issues; warning-class SECURITY DEFINER/disabled leaked-password-protection findings remain. The branch includes performance-only RLS initplan fixes; hosted configuration and schema remain untouched.

## Completion gate

Nafas is not ready for final acceptance until automatic progress/streak/reward behavior is defined and implemented, pending migrations are applied and verified in a non-production hosted environment, and the multi-account / Android / audio / touch / reconnect acceptance items in the matrix pass.
