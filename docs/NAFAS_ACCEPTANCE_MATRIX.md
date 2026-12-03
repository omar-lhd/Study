# Nafas acceptance matrix

Canonical working branch: feature/study-phase3-integrated-completion.

“Implemented” means integrated code exists. “Automated” means the repository's CI/pgTAP checks pass. Neither means the hosted Supabase project was migrated or real devices were tested.

| Capability | Repository state | Automated evidence | Remaining acceptance |
|---|---|---|---|
| Email OTP, registration, sign-in and session persistence | Supabase Auth flows and app auth gate implemented | TypeScript, ESLint, unit tests, production build | Verify actual OTP delivery, redirects, expiry and recovery against hosted Auth configuration. Google OAuth remains deferred. |
| Profiles and member discovery | Profile editing and approved-community discovery integrated | Build/lint; chat and Story RLS tests cover membership isolation | Multi-account live privacy/search acceptance. |
| Invitation-code access | Admin code lifecycle and redemption implemented separately from Study Bond and group-session invitations | General CI only | Add focused single-use, expiry, revocation and concurrent-redemption regression tests; verify with separate accounts. |
| Direct/group messaging | Persistent conversations/messages, replies, forwarding, reactions, pinning, search, attachments, voice-note paths, delivery/read receipts and Realtime integrated | pgTAP verifies direct-message persistence, receipt/read state, unread notification creation and unrelated-account denial | Two-device Realtime, typing, attachment Storage authorization, voice recording/playback and reconnect acceptance. |
| Stories | Text/image publishing, audience selection, expiry, viewers, seen state and reactions integrated | pgTAP verifies selected-audience visibility, view persistence and outsider denial | Two-device Realtime and media Storage signed-URL/expiry acceptance. |
| Study Bonds | Pair-scoped invite/accept/end lifecycle, profile UI and Realtime refresh | pgTAP verifies inviter/invitee visibility, outsider denial and membership isolation | Multi-account live acceptance. |
| Teams and challenges | Team create/discovery/join and challenge create/join UI connected to RPCs; access limited to approved members in a shared community | pgTAP verifies team privacy, membership removal, challenge access and client write restrictions | Challenge goal completion/scoring/rewards stay off until approved rules exist. |
| Individual study sessions | Personal timer, goals, notes and history persist locally and recover after refresh | Unit tests cover elapsed-time, pause/resume and completion calculations | Local-device-only; no cross-device personal-session sync. |
| Group study sessions | Create/start/pause/resume/complete, join/leave, attendance intervals, host/moderator checks, voting and event history integrated | pgTAP verifies host controls, member join/leave/rejoin, interval persistence and outsider denial | Multi-device presence, concurrency, 10-person load and reconnect acceptance. |
| Shared prayer behavior | Host syncs next 48 hours to a server-owned schedule; pg_cron pauses the shared timer and records an event independently of host browser connectivity | pgTAP verifies host-only writes, due pause, frozen elapsed time and idempotency | Hosted migration must be applied by owner; verify schedule freshness and actual local prayer-time accuracy. |
| Voice-only group audio | Existing Agora token Edge Function and limited-mic/request lifecycle retained; no video, camera, screen share or recording paths added | Build and database checks | Provider credentials/account eligibility, age/billing eligibility and real Android device tests. Audio quality/latency are not claimed as verified. |
| Collaborative whiteboard | Shared pages/elements persist in Supabase, use Realtime publication and enforce participant/creator/moderator permissions | pgTAP verifies persisted strokes/text, Arabic text, moderator edits and outsider denial | Touch/stylus, multi-device conflict and reconnect acceptance on phone/tablet. |
| Progress and accountability | Private server-calculated XP/streak summary; 48-hour cycle explicit; rule configuration read-only to clients; team/challenge participation persists | pgTAP verifies reward-rule write denial, private summary isolation and 48-hour cycle constant | Automatic qualifying-event/streak updates, XP awards, levels, ranks, shared missions and reward claims remain disabled. No point values or thresholds are fabricated. |
| In-app notifications | Persistent notifications, unread/read state and message/Story triggers integrated | pgTAP verifies message notification creation and unread state | Verify all session/invitation/progress navigation destinations live. Background push is not implemented or claimed. |
| Arabic/English, RTL/LTR, themes and responsive layout | Existing shell supports both languages/directions and dark/light themes; electric-indigo palette aligned to Nafas tokens | Typecheck, ESLint, unit tests and production build | Manual accessibility, contrast, keyboard, phone/tablet and visual acceptance. |
| Production and Android delivery | Work committed to feature branch only | Isolated local migrations, pgTAP and schema lint | No hosted migration, deployment, main merge or Android APK. Preview deployments are disabled. |

## Latest automated evidence

- CI run #488 passed: TypeScript, ESLint, unit tests, production build, disposable local migration application, pgTAP and database schema lint.
- The pgTAP suite now includes Study Bond invitations, team/challenge authorization, progression rule access and private summary, direct chat/Story audience isolation, server prayer scheduling, stale attendance cleanup, group-session lifecycle and whiteboard access.
- All migrations added in this branch remain repository-only until the owner explicitly applies them. No production migration has been run.
- Local CI does not establish hosted Realtime, provider audio, OTP delivery or real-device behavior.

## External and live acceptance items

1. Apply pending migrations to a non-production hosted Supabase project first; verify prayer scheduling and Realtime there. Production remains untouched.
2. Verify email OTP and redirect settings with actual Supabase Auth configuration.
3. Configure/verify the existing Agora provider and confirm account eligibility before testing voice-only audio on real Android devices.
4. Test two approved accounts plus an outsider for messaging, Stories, Study Bonds, group sessions and whiteboard.
5. Test phone/tablet touch and stylus, accessibility, audio permissions, backgrounding, reconnect and multi-device session recovery.
6. Approve progression eligibility, 48-hour streak update semantics, XP values, tiers and reward rules before enabling automatic awards.
7. Decide whether an Android Capacitor package is required; none is built or device-verified here.

This is not a final “done” sign-off while the listed core gaps and live acceptance items remain.
