# Database migration reconciliation

## Hosted project

- Project: `private-study-community`
- Ref: `qoujujwecszmwcabevmv`
- Region: `eu-central-1`
- Status at verification: `ACTIVE_HEALTHY`
- All operations below were performed against this project through the Supabase integration. No reset, table drop, truncate, or production deployment was performed.

## Migration reconciliation — completed

The hosted migration ledger originally contained 45 applied migrations, ending at `20261127151514`. The XP branch contained 15 additional migrations required by the Phase 3, academic planner, progression, and XP features.

Before applying them, the hosted catalog was checked for the Phase 2/session tables, private authorization functions, notification tables, existing Storage buckets, Realtime publication, extensions, and affected data counts. The hosted database already had its original four-table baseline (`profiles`, `study_groups`, `group_members`, `invite_codes`) and the session dependencies needed by the new migration chain. Existing data was not reset or recreated.

The following 15 migrations were applied sequentially and each returned success:

| Repository migration | Version recorded by hosted Supabase ledger |
| --- | --- |
| `20261128220000_phase3_progress_collaboration_foundation` | `20261204103948` |
| `20261129090000_private_academic_planner_foundation` | `20261204103950` |
| `20261201100000_private_academic_goals` | `20261204103953` |
| `20261203120000_fix_stale_session_attendance_cleanup` | `20261204103955` |
| `20261203130000_phase3_team_access_hardening` | `20261204103957` |
| `20261203140000_harden_progression_rule_access` | `20261204103959` |
| `20261203150000_progression_summary_rpc` | `20261204104003` |
| `20261203160000_server_side_prayer_schedule` | `20261204104005` |
| `20261203170000_group_session_progress_engine` | `20261204104007` |
| `20261203180000_challenge_progress_engine` | `20261204104009` |
| `20261203190000_fix_session_vote_transitions` | `20261204104014` |
| `20261203193000_personal_study_session_sync` | `20261204104016` |
| `20261203200000_fix_timer_vote_quorum` | `20261204104018` |
| `20261204103000_xp_economy_v1` | `20261204104020` |
| `20261204120000_xp_focus_streak_sessions` | `20261204104023` |

The integration records its own application timestamp as the migration version. The corresponding SQL files are therefore renamed in this branch to those exact recorded versions (content blobs are unchanged) so future `supabase db push` operations do not attempt to replay already-applied migrations.

## Post-apply verification

Verified from the live database:

- Migration ledger now contains 60 entries: the original 45 plus all 15 above.
- `academic_planner_items`, `progression_rule_configs`, `xp_ledger`, `member_streaks`, `member_achievements`, `progression_daily_counters`, `progression_weekly_counters`, `member_streak_cycles`, and `progression_event_outbox` exist.
- `public.get_my_progress_summary()` and the private progression outbox processor exist.
- `pg_cron` is installed. The XP streak closer and XP outbox worker are active on a one-minute schedule.
- Existing scheduled prayer-pause and challenge-lifecycle jobs remain active.
- XP rules are configured server-side. Task completion and focus credit are enabled; the 48-hour streak cycle and session/quality bonus processors are enabled by their migration logic. Group-participation and helping rewards remain intentionally disabled pending explicit product rules and point values.
- The migration that adds stable whiteboard operation IDs populated the 22 existing whiteboard element rows; no rows were deleted.
- Existing session notes, participant, and notification rows were retained.

## Baseline and local CI

`supabase/local-bootstrap.sql` remains a local-only reconstruction of the original baseline for disposable CI databases; it is deliberately outside `supabase/migrations`. It is not applied to the hosted database. The hosted baseline was verified from the actual live catalog before these migrations were run.

GitHub CI on commit `604dba509a559874ec7c1dc74b53d65d6e71063b` passed TypeScript, lint, tests, build, disposable database migration application, pgTAP, and database lint. CI must run again after the migration filename reconciliation commit.

## Safety

- No `main` changes or PR merge.
- No production deployment.
- No database reset, table recreation, destructive data migration, or service-role exposure.
- No user account was created or impersonated for acceptance testing.


## Preview signup origin blocker

The live `instant-password-signup` Edge Function is still version 1. Its deployed origin allowlist accepts `study-*.vercel.app` and `study.vercel.app`, but not the Nafas project's `nafas-*.vercel.app` preview host. The Nafas password-signup client calls this function, so browser requests from the new Nafas Preview are rejected with `Origin not allowed` before account creation.

A corrected source copy is tracked at `supabase/functions/instant-password-signup/index.ts` on the XP branch. It adds a narrow allowlist for this project's `nafas-*-omar-947f.vercel.app` host pattern and `nafas-five-gray.vercel.app`; it does not expose the service-role key to the browser. The live Edge Function was not replaced: the available deployment action rejected the privileged admin-function deployment at its safety gate. Therefore password signup from Nafas Preview remains unverified and should be treated as blocked until the corrected Edge Function is deployed through an authorized Supabase deployment path.

Existing password sign-in and OTP flows are separate code paths. No account was created or used for acceptance testing.
