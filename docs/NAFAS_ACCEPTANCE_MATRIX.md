# Nafas acceptance matrix

Canonical working branch: feature/study-phase3-integrated-completion.
Latest verified HEAD: f32bd4f895cf1dc4c4058e5ec90727f50c7f8326 (46 commits ahead of the supplied baseline; 0 behind).

“Implemented” means integrated code exists. “Automated” means the repository's CI/pgTAP checks pass. Neither means the hosted Supabase project was migrated or real devices were tested.

| Capability | Repository state | Automated evidence | Remaining acceptance |
|---|---|---|---|
| Email OTP, registration, sign-in and session persistence | Supabase Auth flows and app auth gate implemented | TypeScript, ESLint, unit tests, production build | Verify actual OTP delivery, redirects, expiry and recovery against hosted Auth configuration. Google OAuth remains deferred. |
| Profiles and member discovery | Profile editing and approved-community discovery integrated | Build/lint; chat and Story RLS tests cover membership isolation | Multi-account live privacy/search acceptance. |
| Invitation-code access | Admin code lifecycle and redemption implemented separately from Study Bond and group-session invitations | General CI only | pgTAP verifies unique hashes, single-use redemption, expiry, revocation, invalid codes and atomic membership creation; concurrent race acceptance with separate live accounts remains. |
| Direct/group messaging | Persistent conversations/messages, replies, forwarding, reactions, pinning, search, attachments, voice-note paths, delivery/read receipts and Realtime integrated | pgTAP verifies direct-message persistence, receipt/read state, unread notification creation and unrelated-account denial | Two-device Realtime, typing, attachment Storage authorization, voice recording/playback and reconnect acceptance. |
| Stories | Text/image publishing, audience selection, expiry, viewers, seen state and reactions integrated | pgTAP verifies selected-audience visibility, view persistence and outsider denial | Two-device Realtime and media Storage signed-URL/expiry acceptance. |
| Study Bonds | Pair-scoped invite/accept/end lifecycle, profile UI and Realtime refresh | pgTAP verifies inviter/invitee visibility, outsider denial and membership isolation | Multi-account live acceptance. |
| Teams and challenges | Team create/discovery/join and challenge create/join UI connected to RPCs; access limited to approved members in a shared community | pgTAP verifies team privacy, membership removal, challenge access and client write restrictions | Challenge goal completion/scoring/rewards stay off until approved rules exist. |
| Individual study sessions | Account-scoped local-first cache plus Supabase persistence RPC; session snapshots are validated, owner-only, size-bounded and timestamp-ordered to reject stale multi-device writes. Personal focus/status stays device-local. | Timer calculations; three session merge regression tests; pgTAP checks owner isolation, persistence and stale-write rejection | The additive migration is not applied to the canonical hosted project. Cross-device sync becomes active only after a non-production hosted migration acceptance. Existing legacy unscoped browser data is not auto-assigned to an account. |
| Group study sessions | Create/start/pause/resume/complete, join/leave, attendance intervals, host/moderator checks, voting and event history integrated | pgTAP verifies host controls, member join/leave/rejoin, interval persistence and outsider denial | Multi-device presence, concurrency, 10-person load and reconnect acceptance. |
| Shared prayer behavior | Host syncs next 48 hours to a server-owned schedule; pg_cron pauses the shared timer and records an event independently of host browser connectivity | pgTAP verifies host-only writes, due pause, frozen elapsed time and idempotency | Hosted migration must be applied by owner; verify schedule freshness and actual local prayer-time accuracy. |
| Voice-only group audio | Existing Agora token Edge Function and limited-mic/request lifecycle retained; no video, camera, screen share or recording paths added | Build and database checks | Provider credentials/account eligibility, age/billing eligibility and real Android device tests. Audio quality/latency are not claimed as verified. |
| Collaborative whiteboard | Shared pages/elements persist in Supabase, use Realtime publication and enforce participant/creator/moderator permissions | pgTAP verifies persisted strokes/text, Arabic text, moderator edits and outsider denial | Touch/stylus, multi-device conflict and reconnect acceptance on phone/tablet. |
| Progress and accountability | Private server-calculated XP/streak summary; 48-hour cycle explicit; rule configuration read-only to clients; team/challenge participation persists | pgTAP verifies reward-rule write denial, private summary isolation and 48-hour cycle constant | Server-side group-session XP/streak pipeline and 48-hour cycle are implemented and tested, but all seeded rules remain disabled because approved attendance thresholds and point values are absent. Individual solo sessions remain local-only and do not feed the server ledger. Levels, ranks, shared missions and reward claims are not enabled. |
| In-app notifications | Persistent notifications, unread/read state, message/Story/session triggers, challenge-completion, XP-award and private study-goal completion notifications integrated; recipient-filtered Realtime subscription with 20-second polling fallback | pgTAP verifies message unread state, challenge/XP/goal notification persistence and idempotency, and RLS authorization | Two-account Realtime delivery and notification navigation still need hosted acceptance. Background push is not implemented or claimed. |
| Settings | Language, theme, account, privacy, notifications, sound, device, focus and group defaults have working controls. Sound/group settings sync via profile metadata; device/focus remain local. | Typecheck, lint, unit tests and production build | Manual browser/device acceptance; connected-device inventory and remote device revocation are not implemented. |\n| Arabic/English, RTL/LTR, themes and responsive layout | Existing shell supports both languages/directions and dark/light themes; electric-indigo palette aligned to Nafas tokens | Typecheck, ESLint, unit tests and production build | Manual accessibility, contrast, keyboard, phone/tablet and visual acceptance. |
| Production and Android delivery | Work committed to feature branch only | Isolated local migrations, pgTAP and schema lint | No hosted migration, deployment, main merge or Android APK. Preview deployments are disabled. |

## Latest automated evidence

- CI run #520 passed: TypeScript, ESLint, unit tests, production build, disposable local migration application, pgTAP and database schema lint. The suite contains 17 pgTAP files and 238 assertions.
- Regression coverage includes invitation-code lifecycle, Study Bond invitations, team/challenge authorization, progression rule access/private summaries/48-hour streaks, direct chat/Story audience isolation, server prayer scheduling, stale attendance cleanup, group-session lifecycle/voting, speaker seats, whiteboard access, goal/challenge/XP notifications and RLS initplan policy semantics.
- The repository contains 58 migration files; the hosted Supabase project reports 45 applied versions, leaving 13 repository migrations unapplied. They remain repository-only until the owner explicitly applies them to a non-production project first. No production migration has been run.
- Local CI does not establish hosted Realtime, provider audio, OTP delivery or real-device behavior.

## Security and schema advisories

- The hosted Supabase project currently reports no critical advisor issues. Warning-class findings remain, including SECURITY DEFINER RPC exposure advisories and disabled leaked-password protection. Public SECURITY DEFINER RPCs were manually queried for auth.uid() guards and fixed search_path settings; warnings are not treated as proof of a vulnerability or as a substitute for full authorization review.
- The branch adds an additive migration to optimize eight auth.uid() RLS predicates without changing their authorization conditions. It also corrects the session snapshot function volatility. The hosted project will not reflect these changes until migrations are applied.
- Latest local schema lint still reports unused local variables in public.add_shared_study_session_note; no functional test failure results, but this warning remains to be cleaned up.

## External and live acceptance items

1. Apply the 12 pending migrations to a non-production hosted Supabase project first; verify notifications, prayer scheduling, Realtime, and RLS behavior there. Production remains untouched.
2. Verify email OTP and redirect settings with actual Supabase Auth configuration.
3. Configure/verify the existing Agora provider and confirm account eligibility before testing voice-only audio on real Android devices.
4. Test two approved accounts plus an outsider for messaging, Stories, Study Bonds, group sessions and whiteboard.
5. Test phone/tablet touch and stylus, accessibility, audio permissions, backgrounding, reconnect and multi-device session recovery.
6. Approve progression eligibility, 48-hour streak update semantics, XP values, tiers and reward rules before enabling automatic awards.
7. Decide whether an Android Capacitor package is required; none is built or device-verified here.
8. Enable leaked-password protection in Supabase Auth settings when approved by the project owner; no live Auth settings were changed.

This is not a final “done” sign-off while the listed core gaps and live acceptance items remain.
