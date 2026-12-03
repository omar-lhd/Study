# Nafas — Implementation Status

This is a code-state report, not final acceptance. A passing build does not prove hosted Supabase behavior, multi-account Realtime, provider audio or device-level functionality. See NAFAS_ACCEPTANCE_MATRIX.md for the working acceptance record.

## Implemented in the current branch

### Application shell, identity and access
- Next.js App Router, TypeScript, responsive shell, Arabic/English RTL/LTR, dark/light themes and Nafas electric-indigo tokens.
- Supabase email OTP authentication, activation-code gate, profile setup and approved-community membership checks.
- Protected admin invitation-code management and server-side Edge Function authorization.
- Profile editing, member discovery and community-scoped relationships.

### Chats, Stories and social
- Cloud-backed direct/group conversations, persistent message history, replies, forwarding, editing, deletion, reactions, pin/mute, search, delivery/read receipts, attachments and voice-note paths.
- Realtime typing/presence and message updates with polling fallback and IndexedDB offline cache/outbox.
- Stories support text/images, community or selected-member audience, viewers, seen state, reactions, expiry and owner-only deletion.
- Study Bond invitation/accept/end lifecycle with pair-scoped RLS and Realtime refresh.
- Team create/discovery/join and challenge create/join connected to database RPCs and scoped to approved members of shared communities.

### Study and academic workflow
- Academic subjects, stages, descriptions, chapters, lessons, tasks, homework, exams, calendar, weekly schedule and goals.
- Personal solo sessions preserve timer/goals/notes/history locally and recover on refresh; they are not cloud-synced.
- Shared sessions are Supabase-backed with invitations, participant roles, join/leave, shared timer, attendance intervals, goals/notes, chat/events, pause/time-change voting, speaker seats and collaborative whiteboard.
- Shared prayer times are synchronized by the host to a server-owned 48-hour schedule. A pg_cron job pauses the shared timer and writes a session event without requiring the host browser to remain connected. Personal auto-pause remains device-local.

### Progress and notifications
- Private server-calculated XP/streak summary UI, with the required 48-hour cycle displayed.
- Progression rule configuration is read-only to authenticated clients; clients cannot enable or alter reward values.
- In-app notifications persist unread/read state and message/Story events create notifications.
- Team/challenge participation is persisted; scoring and rewards remain disabled because approved rule values/thresholds are not present.

## Known limitations — do not describe these as complete

- Automatic qualifying-event streak updates, XP award processing, level/rank thresholds, shared-mission progression and reward claims remain disabled pending approved rules. The UI does not fabricate point values or levels.
- Personal solo sessions remain local-only and do not synchronize across devices.
- No background push delivery or general server-side reminder scheduler. In-app reminders require the app to be open; browser notifications require permission.
- Voice-only Agora audio requires provider credentials/account eligibility and real Android device acceptance. No audio quality, latency, echo or multi-device reliability claim is made.
- Whiteboard persistence and authorization are automated; touch/stylus, conflict resolution and multi-device reconnect still need real-device acceptance.
- No end-to-end encryption (E2EE).
- No Android APK/Capacitor package has been built and tested.
- No production deployment, hosted Supabase migration or main merge has been performed. Preview deployments remain disabled.

## Verification

- GitHub Actions run #488 passed TypeScript, ESLint, unit tests, production build, full tracked migration application on a disposable local Supabase stack, pgTAP and database schema lint.
- Regression coverage includes Study Bond invitations, team/challenge authorization, progression rule access and private summary, direct chat/Story audience isolation, server prayer scheduling, stale attendance cleanup, group-session lifecycle and whiteboard access.
- Hosted migration versions are preserved; new migrations remain repository-only until explicitly applied by the owner.
- No production data was changed.

## Completion gate

Nafas is not ready for final acceptance until automatic progress/streak/reward behavior is defined and implemented, pending migrations are applied and verified in a non-production hosted environment, and the multi-account / Android / audio / touch / reconnect acceptance items in the matrix pass.
