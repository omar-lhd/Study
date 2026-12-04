# Nafas XP Economy & Progression — Verified Specification

**Version:** 2.0 — evidence-based design candidate  
**Date:** 2026-12-04  
**Status:** Implemented on `feature/xp-economy-implementation`; awaiting review and hosted migration reconciliation  
**Repository inspected:** `omar-lhd/Study`, base `main` at `4b065c3ff97fb0fcc037df23f3d5a3c61df1e54a`; implementation branch `feature/xp-economy-implementation`  
**Supabase inspected:** `private-study-community`, ref `qoujujwecszmwcabevmv`, `eu-central-1`, PostgreSQL 17  
**Safety:** All Supabase inspection was read-only. No database, repository source, production setting, or deployment was changed.

> This document replaces the previous unverified draft. It distinguishes current implementation evidence from the intended economy. The proposed numerical rules are not live rewards and must remain disabled until the migration and acceptance gates in §19 pass.

---

## 1. Executive decision

Nafas should use **one lifetime XP balance**. XP is earned from meaningful, verifiable learning effort and outcomes. It is never spent, bought, transferred, or removed for missing a study window. Cosmetic progression unlocks from lifetime XP and one-time achievements.

The v1 economy should contain five recurring sources:

1. Server-verified focused study minutes.
2. Completed academic tasks/homework, but only after the planner stores effort estimates and server-owned completion timestamps.
3. A declared session-duration goal that is met.
4. A quality study session.
5. A completed, qualifying 48-hour consistency cycle.

Achievements award one-time XP at meaningful lifetime milestones. Peer help, group objectives, daily-plan completion, weekly focus goals, and challenge rewards are designed as **future/disabled events**, not assumed to exist today.

**Do not add periodic “still studying?” check-ins.** Use server-recorded session intervals, device heartbeats, pause state, and stale-presence expiry. The user should not have to repeatedly tap a button to prove they are studying.

**Do not activate XP on the hosted Supabase project yet.** The live database is missing the progression and planner schema present in `main`; 13 repository migrations are unapplied. Migration reconciliation is a prerequisite, not an XP implementation detail.

---

## 2. Evidence and verified current state

### 2.1 Repository

The inspected `main` HEAD is `4b065c3ff97fb0fcc037df23f3d5a3c61df1e54a` (commit dated 2026-12-03T12:10:47Z). Relevant files:

| Area | Verified repository evidence | What it proves |
|---|---|---|
| Profile/progression UI | `features/profile/profile-view.tsx`, `features/profile/progression-summary.tsx` | The profile view renders a progression summary. It reads total XP, streak, recent ledger rows, rules, and achievements. |
| XP data access | `features/study/sessions/use-sessions.ts` | Client helpers query `xp_ledger`, `progression_rule_configs`, `member_streaks`, `member_achievements`, and `achievement_definitions`. |
| Group sessions | `features/study/sessions/use-sessions.ts`, `lib/sessions/cloud-repository.ts` | Shared sessions are cloud-backed; solo sessions use a local-first, account-scoped repository with an optional remote snapshot path. |
| Planner | `features/planner/planner-workspace.tsx`, `lib/planner/service.ts` | Planner UI uses academic subjects, chapters, and planner items. Task completion currently PATCHes `status` and a client-generated `completed_at`. |
| Challenges | `features/community/challenges-view.tsx` | Team/challenge UI calls team/challenge RPCs and reads challenge progress. |
| Shared session data | `supabase/migrations/20261128220000_phase3_progress_collaboration_foundation.sql` and later migrations | The repository defines attendance, streak, progression, challenge, and XP infrastructure. |
| App shell | `components/layout/app-shell.tsx` | There is no persistent XP indicator in the current shared shell. |
| Profile routing | `app/(app)/profile/page.tsx` | Progression summary is part of `/profile`; `/profile/[section]` is retired and returns 404. |

The `ProgressionSummary` component is not a full level/rank system. It currently displays total XP, current/longest streak, achievement count, recent XP rows, and achievement definitions. The inspected app shell does not yet display a persistent XP/level indicator.

### 2.2 Live Supabase state

The connected project is active and healthy. The live public schema currently contains the identity, invitation, chat/story/notification, and shared-session tables. RLS is enabled on the inspected public tables.

The hosted migration ledger contains **45 applied migrations**, ending at `20261127151514`. The current repository contains **58 migration files**, so **13 migrations are not applied to the hosted project**:

- `20261128220000_phase3_progress_collaboration_foundation`
- `20261129090000_private_academic_planner_foundation`
- `20261201100000_private_academic_goals`
- `20261203120000_fix_stale_session_attendance_cleanup`
- `20261203130000_phase3_team_access_hardening`
- `20261203140000_harden_progression_rule_access`
- `20261203150000_progression_summary_rpc`
- `20261203160000_server_side_prayer_schedule`
- `20261203170000_group_session_progress_engine`
- `20261203180000_challenge_progress_engine`
- `20261203190000_fix_session_vote_transitions`
- `20261203193000_personal_study_session_sync`
- `20261203200000_fix_timer_vote_quorum`

A direct read-only catalog check returned `NULL` for all of these live objects:

- `public.xp_ledger`
- `public.progression_rule_configs`
- `public.member_streaks`
- `public.member_streak_events`
- `public.member_achievements`
- `public.achievement_definitions`
- `public.study_challenges`
- `public.academic_planner_items`
- `public.academic_study_goals`
- `public.personal_study_sessions`

The live project does have `study_sessions`, `study_session_participants`, and `study_session_intervals`. It does **not** have the XP/planner tables that the latest application code expects.

**Runtime consequence:** `/profile` currently calls `get_my_progress_summary` and reads the XP/progression tables. Those objects are absent from the hosted database, so the component will show its progress-load error until the relevant migrations are reconciled and applied in a safe environment. This is not proof of a bad UI; it is a repository/live-database migration gap.

### 2.3 Migration source findings

The repository's `20261128220000_phase3_progress_collaboration_foundation.sql` defines:

- `progression_rule_configs`
- `xp_ledger`
- `member_streaks` and `member_streak_events`
- `achievement_definitions` and `member_achievements`
- Study teams, challenges, Study Bonds, and supporting structures

The four seeded progression rules (`individual_study`, `shared_study`, `group_participation`, `helping`) are **disabled** and have `points = NULL`. That is deliberate: the migration does not approve reward values.

The later `20261203170000_group_session_progress_engine.sql` adds a trigger for completed shared sessions. It only calls the reward writer when `group_participation` is enabled and configured with a valid attendance threshold. Streak tracking is separately controlled by `eligibility.track_streak`.

The later challenge migration explicitly rejects configured scoring/rewards and stores challenge progress only. Team/challenge participation is not an XP source today.

### 2.4 Important existing limitations

1. **Solo sessions:** `lib/sessions/cloud-repository.ts` keeps personal sessions in an account-scoped local cache and attempts to sync them to `personal_study_sessions`. Its comments explicitly describe the remote path as unavailable when the migration has not been applied. The migration `20261203193000_personal_study_session_sync.sql` is pending. Therefore solo session time is not yet a trusted hosted XP source.
2. **Planner tasks:** `academic_planner_items` is introduced by an unapplied migration. Its schema has `status`, `priority`, `due_at`, and `completed_at`, but no `estimated_minutes`, `planned_for`, or `started_at`. The current service sends `completed_at` from the client. XP must not trust that client timestamp.
3. **Weekly goals:** `academic_study_goals` stores a title, description, target date, and completion timestamp. It is not a weekly focus-minute target and must not be treated as one.
4. **Achievements:** the repository defines achievement tables, but no complete general-purpose achievement evaluator or approved achievement catalogue is seeded in the inspected migration chain.
5. **Levels/ranks:** no authoritative level threshold table or complete rank progression engine exists in the inspected implementation.
6. **Current streak implementation needs correction:** `private.record_member_streak_event` increments the streak for each distinct qualifying source event while the previous deadline has not expired. The group-session trigger calls it for each completed group session. Multiple sessions inside one 48-hour period can therefore increment the count multiple times. That is not “one completed 48-hour cycle = one increment.” The XP design must not reuse this behavior unchanged.
7. **Migration documentation drift:** `docs/DATABASE_MIGRATION_RECONCILIATION.md` describes an earlier state with only three unapplied migrations. The live ledger and current repository show 13 unapplied migrations. Use the live ledger and current `main` tree as the source of truth.

---

## 3. Product principles

- **Effort over clicks:** no points for opening the app, opening a page, sending a message, viewing a Story, reacting, or joining a room.
- **One study minute, one focus award:** group and solo credited minutes use the same curve and daily cap.
- **Outcome rewards are separate and bounded:** a completed task may earn a small outcome reward in addition to focus time, but task XP is tied to effort estimates and real completion, not arbitrary task count.
- **No social access advantage:** group users must not earn more simply because they have more peers available. Any future collaboration reward must have an equivalent solo path or be cosmetic.
- **No repeated proof burden:** no mandatory 45-minute check-in prompts. Server timestamps and existing presence/heartbeat data are the preferred evidence.
- **No punishment:** missed cycles do not remove earned XP. A streak can reset; lifetime XP cannot.
- **Server authority:** the client never submits an XP amount or a trusted completion timestamp.
- **Idempotent and explainable:** every award has a stable source identity, a rule version, and a user-readable reason. Duplicate delivery creates no duplicate reward.
- **Graceful degradation:** XP processing must not prevent the planner or study-session workflow from being saved.
- **No financial or competitive pressure:** XP is not purchasable, transferable, or redeemable for academic advantage.

---

## 4. XP event catalogue

Status meanings: **V1 after prerequisites** means the feature exists or is planned in `main`, but the required backend source/migration/fields must be verified first. **Future** means the event should remain disabled until its product workflow exists and is accepted.

| ID / event | Reward | Eligibility and source | Status |
|---|---:|---|---|
| `focus_credit` | Variable, §5 | Server-verified active study minutes, aggregated per user per study-day. Same curve for solo/group. | V1 after solo sync and group-engine reconciliation |
| `task_completed` | 1–18 XP, §6 | One-time completion of a task/homework with server-owned `completed_at` and an `estimated_minutes` value. | V1 after planner schema/API update |
| `session_goal_met` | 6 / 4 / 2 XP | Goal duration declared before session start; credited duration reaches at least 90% of target and 15 minutes minimum. | V1 after trusted solo/group goal source verified |
| `quality_session` | 6 XP | At least 40 credited minutes in one session. Same threshold for solo and group. Max 2/day, 6/week. | V1 after trusted session intervals exist for both types |
| `streak_cycle_completed` | 4 / 6 / 8 XP | One successful anchored 48-hour cycle with at least 20 credited minutes in the cycle. | V1 after streak engine correction |
| `achievement_awarded` | Per definition | One-time lifetime threshold, evaluated from confirmed ledger/counters. | V1 after evaluator and seeded definitions |
| `daily_plan_completed` | 10 XP | At least 2 tasks and 45 estimated minutes in a locked daily snapshot; at least 80% completed by count and estimated minutes. | Future; `planned_for` and snapshot semantics absent |
| `weekly_focus_goal_met` | 10–30 XP | A user-set weekly focus target, locked before the first credited minute of the week. | Future; current academic goals are not weekly focus goals |
| `peer_help_acknowledged` | 5 XP | A recipient marks a specific answer to a flagged question as helpful; only helper is paid. | Future; no validated help-ack workflow |
| `group_objective_met` | 0 in v1 | Shared session objective completion may become a small collaboration event only after contribution attribution and a solo equivalent exist. | Future/disabled |
| `challenge_milestone` | 0 in v1 | Challenge progress is currently attendance-based and reward scoring is deliberately disabled. | Future/disabled |

### 4.1 Explicit zero-XP events

The following must never directly award XP: account creation, invitation-code redemption, profile completion, app opens, login streaks, message count, Story views/reactions, likes, chat replies, session creation, session joining, hosting/moderation, microphone time, notes, whiteboard strokes, task creation, task edits, task reopening, sub-step toggles, and challenge creation/joining.

A meaningful answer can become a future peer-help event only when it is tied to a real question and the recipient explicitly confirms usefulness. Arbitrary chat engagement is not a proxy for learning.

---

## 5. Focus-credit calculation

### 5.1 Daily curve

For each user and local study-day, let `m` be the accumulated **server-credited active minutes**, capped at 300. The cumulative focus function is:

```text
F(m) = 0.80 * min(m, 60)
     + 0.50 * min(max(m - 60, 0), 60)
     + 0.30 * min(max(m - 120, 0), 60)
     + 0.10 * min(max(m - 180, 0), 120)

focus_award = floor(F(after_minutes)) - floor(F(before_minutes))
```

Reference values: 60 minutes = 48 XP; 120 = 78 XP; 180 = 96 XP; 300 or more = 108 XP. Splitting one study block into multiple sessions does not increase total focus XP.

### 5.2 Trusted time source

**Shared sessions:** use the server-owned `study_session_intervals` / participant presence records and the authoritative session pause/resume state. Union overlapping intervals for the same user so multiple devices cannot double-count. Exclude paused and stale presence. Never use microphone/speaking time.

**Solo sessions:** do not pay from browser-only timer state. First apply and validate the pending account-scoped personal-session sync migration in a disposable environment. The server must derive duration from ordered state transitions/server timestamps and reject duplicate/out-of-order updates. Only then can solo sessions feed the same focus pipeline.

**No periodic check-ins:** a background timer should not need a user to tap “still studying” every 45 minutes. Existing heartbeat/attendance expiry and server-side session lifecycle are the preferred controls. If a client disappears, the server closes or expires its presence according to the existing session lifecycle policy.

### 5.3 Daily boundary and timezone

Use the account's persisted IANA timezone. The proposed study-day boundary is 04:00 local to avoid splitting a late-night session at midnight. Timezone changes take effect at the next study-day boundary and are rate-limited. If the account timezone is missing/invalid, use UTC and expose that as a temporary limitation; never infer it from a client-supplied timestamp.

---

## 6. Task-completion XP

### 6.1 Required schema/API prerequisite

The current `academic_planner_items` schema has no effort estimate or planned-day field. Before enabling task XP, add:

- `estimated_minutes integer null`, constrained to a sensible range (1–600).
- `planned_for date null`, for future plan-snapshot behavior (not required for basic task XP).
- A server-authoritative completion transition. The client must call a completion RPC or update status while a trigger sets `completed_at = now()`; client-supplied `completed_at` must not be trusted.

Do not add `started_at` just to support the XP formula unless the product actually needs task-start tracking. `created_at` is sufficient for the dwell anti-abuse calculation.

Only `task` and `homework` item types are eligible. Lessons and exams are not currently completable under the planner table constraint and must not be assumed to emit completion events.

### 6.2 Reward bands

| Estimated effort | XP |
|---|---:|
| Under 10 minutes (“quick”) | 1 XP, first 3/day |
| 10–24 minutes | 3 XP |
| 25–49 minutes | 7 XP |
| 50–89 minutes | 12 XP |
| 90–600 minutes | 18 XP |

### 6.3 Anti-farming and caps

- One paid completion per task ID, ever. Reopening/re-completing never pays again.
- Dwell factor: `min(1, elapsed_since_created_minutes / (0.25 * estimated_minutes))`. This only reduces implausibly instant completion; it never increases XP.
- Daily effort budget: `90 + 1.5 * credited_focus_minutes` estimated minutes. Each paid task consumes its estimated minutes from the budget in completion order.
- Taper: first 5 non-quick tasks/day at 100%, tasks 6–8 at 50%, tasks 9+ at 0%.
- Daily task XP cap: 40.
- No priority multiplier in v1. Priority is user-controlled and is not a reliable measure of actual learning effort.
- No on-time bonus in v1. Due dates are useful planner data but can be gamed and do not prove learning.
- Task XP remains disabled if `estimated_minutes` is missing; do not silently invent a default estimate.

---

## 7. Session bonuses

### 7.1 Declared session goal

A session goal must be recorded before the session begins. If the credited session duration is at least `max(15 minutes, 90% of declared duration)`, award the next daily bonus: 6 XP, then 4 XP, then 2 XP. Maximum three successful goal bonuses/day. A goal declared after starting does not qualify.

The goal value must be server-stored and immutable after the first credited minute. Do not infer it from actual elapsed time.

### 7.2 Quality session

Award 6 XP for a session with at least 40 credited minutes. Limit to 2/day and 6/week. The threshold is identical for solo and group sessions; a user does not earn a structural advantage by having peers available. This is a deep-focus reward, not a microphone or attendance reward.

---

## 8. 48-hour consistency system

The user-facing product rule is a **48-hour cycle**, not a 24-hour daily streak. The current repository function must be corrected before use because it increments on each qualifying source event inside the current deadline.

### 8.1 Required semantics

- The first qualifying focus event anchors the first 48-hour window.
- A window qualifies when its aggregate credited focus reaches at least 20 minutes.
- A window produces at most one streak increment and at most one cycle reward, regardless of how many sessions occur inside it.
- The next window begins exactly at the previous window's end; windows do not follow UTC midnight.
- If a window closes below 20 credited minutes, the consecutive streak resets to zero. Lifetime XP and longest streak are never reduced.
- Multiple sessions in one 48-hour window contribute to the same aggregate; they do not create multiple streak increments.

### 8.2 Cycle reward

| Consecutive qualifying cycle | XP |
|---|---:|
| Cycles 1–4 | 4 per cycle |
| Cycles 5–14 | 6 per cycle |
| Cycles 15+ | 8 per cycle |

Milestone awards replace (do not stack on top of) the normal cycle reward at cycles 3, 7, 15, 30, 60, 120, and 180: 10, 20, 40, 75, 120, 200, and 300 XP respectively.

### 8.3 Backend correction

Store a cycle anchor/window index and the aggregate credited minutes per active 48-hour window. Enforce one award per `(user_id, cycle_index)`. Do not use “every completed session increments current_streak.” The existing `record_member_streak_event` function may remain useful for idempotent source recording, but its current increment rule is not sufficient to represent cycle completion.

---

## 9. Achievements and level progression

### 9.1 One-time achievements

| Category | Milestones (lifetime) | XP awards |
|---|---|---|
| Credited focus hours | 10, 50, 100, 250, 500, 1,000 | 20, 50, 100, 200, 350, 600 |
| Paid tasks | 25, 100, 250, 500 | 15, 40, 80, 150 |
| Quality sessions | 5, 25, 100 | 15, 50, 120 |
| 48-hour cycles | 3, 7, 15, 30, 60, 120, 180 | 10, 20, 40, 75, 120, 200, 300 (replaces that cycle's normal reward) |

Achievement thresholds are evaluated from authoritative counters/ledger events. Each achievement can be granted once. Do not award profile-completion, first-login, or first-task onboarding XP; those actions are either not study effort or already represented by normal event rewards.

### 9.2 Lifetime XP and level curve

Recommended v1 level cost:

```text
XP from level n to n+1 = round_to_nearest_5(85 + 12 * n^1.5)
```

Cumulative XP is the sum of all prior level costs. Level 1 starts at 0 XP. Level 50 is the final named level; after level 50, each additional 5,000 lifetime XP grants one Summit star. This curve is the simulation-tested candidate in §17.

### 9.3 Ranks

| Rank | Levels |
|---|---|
| Spark | 1–5 |
| Rhythm | 6–12 |
| Focus | 13–20 |
| Flow | 21–30 |
| Depth | 31–40 |
| Mastery | 41–49 |
| Summit | 50+ |

Rank titles, profile frames, showcase slots, and restrained accent unlocks are cosmetic. Do not create Study Buddy form unlocks until a Study Buddy feature actually exists. No XP store or spendable currency in v1.

---

## 10. Future events and explicit gates

### 10.1 Daily plan completion — future

Requires `planned_for` and a locked day snapshot. Snapshot must contain at least 2 eligible tasks and at least 45 estimated minutes, frozen at the 04:00 local study-day boundary or before the first task completion. Award 10 XP once/day only if at least 80% of snapshot tasks **and** 80% of snapshot estimated minutes are completed. Tasks added after the snapshot do not change the denominator.

### 10.2 Weekly focus goal — future

Do not repurpose `academic_study_goals`. A separate weekly target must be set before the first credited minute of the week and may not be lowered after the week begins. Suggested award: `10 + round(target_minutes / 1200 * 20)`, for targets clamped to 120–1,200 minutes. Award once/week.

### 10.3 Peer help — future

Only a verified answer linked to a question may qualify. The recipient (not the helper) confirms “This helped.” Only the helper earns 5 XP. Suggested limits: 3/day, 4/week, maximum 2 paid acknowledgements per ordered pair per rolling 7 days. Require a distinct helper/recipient, one acknowledgement per answer, and a short pending/review window. No XP for messages, reactions, or arbitrary praise.

### 10.4 Group objective and challenge rewards — future

The challenge engine currently tracks sessions/shared minutes but deliberately has no approved scoring or reward values. Group objective rewards must not be enabled until the product has contribution attribution, anti-collusion rules, and an equivalent solo route. Creating/joining a team or challenge earns zero XP.

---

## 11. Economy caps and fairness

### 11.1 Recurring daily ceiling

With v1 recurring sources:

- Focus: 108/day
- Session-goal bonuses: 12/day
- Quality sessions: 12/day
- Tasks: 40/day
- Streak cycle: at most 8 in a qualifying 48-hour window

The implementation should enforce per-source caps and a defensive daily recurring cap of **180 XP**. One-time achievement/milestone awards are outside the recurring cap but each is individually idempotent. Future peer-help/group-objective/daily-plan/weekly-goal values are not included in the v1 simulation or v1 daily ceiling.

### 11.2 Fairness targets

- High-volume study earns more total XP, but less XP per hour due to the diminishing focus curve.
- Efficient shorter sessions should retain a substantial share of a normal learner's progression.
- Users with limited social opportunities should progress at essentially the same rate as group-heavy users with comparable focus/task activity.
- No profile should earn XP merely from creating more tasks, joining more rooms, or sending more messages.

---

## 12. Backend architecture and required changes

### 12.1 Reuse existing foundation; do not duplicate it

After migration reconciliation, reuse the repository's existing:

- `progression_rule_configs`
- `xp_ledger`
- `member_streaks` / `member_streak_events`
- `achievement_definitions` / `member_achievements`
- `study_session_intervals` / `study_session_participants`
- `academic_planner_items`
- `personal_study_sessions`

Do not create a second XP ledger or second streak table.

### 12.2 Required schema refinements

1. Expand `progression_rule_configs.category` beyond the current four values so focus, task, session bonus, streak, and achievement events have explicit categories.
2. Preserve `xp_ledger` as append-only. Its current `points > 0` constraint cannot represent negative corrections. Use a separate append-only `xp_ledger_adjustments` table with signed `delta_points`, `reason`, `source_ledger_id`, `actor`, and timestamp; compute displayed balance as ledger credits plus adjustments.
3. Preserve stable idempotency. The existing unique `(user_id, source_event_type, source_event_id)` key can represent distinct award types if `source_event_type` is specific (e.g. `focus_window.credited`, `session.quality_awarded`). If the implementation needs multiple awards for one event type/source, add a deterministic `idempotency_key` and unique `(user_id, idempotency_key)` rather than weakening uniqueness.
4. Add per-user/day and per-user/week counters or a locked aggregate row to enforce caps transactionally under concurrent requests.
5. Add the planner fields/API in §6.1 before task XP is enabled.
6. Add a server-authoritative 48-hour cycle index and aggregate-minute tracking in §8.3.
7. Seed achievement definitions only after the final thresholds and localized names are approved. Definitions remain disabled until the evaluator and tests are deployed.
8. Add an XP outbox/worker or equivalent retryable pipeline so reward-processing failures cannot roll back core planner/session actions. Outbox rows must be inserted transactionally from trusted source transitions; the worker must be idempotent.

### 12.3 Server-authoritative calculation

Clients submit only action intent and stable client event IDs. Server-side code reads trusted source rows, calculates XP, applies caps, and writes the ledger. No client request may contain `points`, a final XP amount, a trusted elapsed duration, a trusted completion timestamp, or another user's ID as the award recipient.

The current `private.record_xp_reward` is a useful fixed-rule insertion primitive, but it does not implement the full dynamic focus/task formulas or daily/weekly cap accounting. Extend it or add a dedicated calculator/processor; do not assume the current function is already the full XP engine.

### 12.4 RLS and function security

- All new public-schema tables must have RLS enabled.
- Users may read only their own XP ledger, streak state, and achievements.
- Authenticated clients may read enabled progression rules/achievement definitions only.
- Clients cannot insert/update/delete XP ledger rows, counters, rules, or achievements.
- Keep privileged award functions in the non-exposed `private` schema; revoke execution from `PUBLIC`, `anon`, and `authenticated`. Grant only the minimum trusted role/function access.
- Any public `SECURITY DEFINER` summary RPC must derive the user from `auth.uid()`, accept no arbitrary user ID, set a safe `search_path`, and be explicitly granted only to `authenticated`.
- Never use user-editable profile metadata/JWT user metadata for authorization decisions.

---

## 13. UI/UX specification

### 13.1 Persistent indicator

Add a compact XP/level indicator to the authenticated app shell. It must fit mobile top bar, tablet rail, and desktop sidebar without crowding primary navigation. It shows current level, rank mark, and progress to next level; tap opens the XP details surface.

### 13.2 XP details surface

The current `/profile` embeds a summary card. Extend it into a dedicated progression section without relying on the retired `/profile/[section]` route. Include:

1. Level, rank, lifetime XP, and progress to next level.
2. Recent XP ledger with reason and timestamp.
3. Current/longest 48-hour streak and next cycle deadline.
4. Achievement catalogue with locked/unlocked states and progress.
5. Cosmetic unlocks and equipped profile items.
6. A transparent “Why did this action earn zero XP?” explanation for capped/ineligible events.

### 13.3 Feedback

- XP gains are non-blocking and coalesced; no modal for ordinary XP.
- Session end shows one summary with focus XP, session-goal bonus, quality bonus, and total.
- Achievement and level-up notices are dismissible.
- No loss countdown, guilt copy, forced streak rescue, or celebratory sound by default.
- Respect reduced motion.

### 13.4 Localization and themes

Use the existing Arabic/English locale provider and RTL/LTR layout. All strings must be translation keys. XP values use locale-aware number formatting. Follow the existing semantic color tokens for both dark and light themes; never hard-code a dark-only accent. Progress indicators must remain accessible without color alone.

---

## 14. Corrected simulation model

The previous `xp_sim.py` is not accepted as a validation source because it:

- Grants every onboarding reward automatically to every simulated user on day zero.
- Generates tasks and treats them as completed with `dwell=1.0`; it does not model task creation/completion timing or eligibility transitions.
- Generates session-goal success using probabilities rather than checking a declared target duration.
- Grants group quality/objective events without faithfully modelling the required peer-overlap/contribution evidence.
- Models streaks as fixed two-day calendar blocks, not the repository's actual source-event increment logic or a corrected anchored 48-hour cycle.
- Models weekly-goal targets as random values derived from expected activity rather than a user-declared, locked target.
- Does not model the peer-help pair cap/pending state, and its comeback gap is five days while the document says 96 hours.
- Uses a hard-coded output path and a separate generator script, making reproduction environment-specific.

The replacement `xp_sim.py` is event-driven and portable. It models task creation and later completion separately, session goals against declared durations, credited minutes, a single anchored 48-hour cycle per window, no onboarding grant, and solo/group quality at the same threshold. It intentionally excludes future events until their source workflows exist.

---

## 15. Simulation results

### 15.1 Method

- 300 synthetic users per profile at 7, 30, 90, and 180 days.
- 60 synthetic users per long-term profile through 1,800 days.
- Fixed random seeds for reproducibility.
- Profiles: light but consistent, normal active, highly active, mostly independent, group-heavy, limited social opportunity, and efficient shorter-session learner.
- Synthetic assumptions only; these are not real Nafas analytics or forecasts.
- The simulation covers v1 recurring sources plus one-time achievements. It does **not** include daily-plan, weekly-goal, peer-help, group-objective, challenge, comeback, or onboarding rewards.

### 15.2 180-day results

| Profile | Mean XP | P10–P90 XP | Median level | Credited hours | XP / credited hour |
|---|---:|---:|---:|---:|---:|
| Light but consistent | 5,423 | 5,057–5,793 | 15 | 74.5 | 72.8 |
| Normal active | 13,685 | 13,162–14,259 | 23 | 215.6 | 63.5 |
| Highly active | 23,521 | 22,783–24,203 | 29 | 502.0 | 46.9 |
| Mostly independent | 13,695 | 13,059–14,316 | 23 | 215.9 | 63.4 |
| Group-heavy | 13,678 | 13,081–14,316 | 23 | 215.5 | 63.5 |
| Limited social opportunity | 13,695 | 13,059–14,316 | 23 | 215.9 | 63.4 |
| Efficient shorter-session learner | 9,334 | 8,974–9,707 | 19 | 115.9 | 80.6 |

### 15.3 Fairness interpretation

- High vs normal: **1.72× XP for 2.33× credited hours**. The curve compresses high-volume activity.
- Efficient vs normal: **68.2% of XP for 53.8% of credited hours**. Shorter focused study remains worthwhile.
- Group-heavy vs limited-social: approximately **−0.12% XP** at nearly identical credited hours. The simulation does not give a social-access advantage.
- Light vs normal: approximately **39.6% XP for 34.6% of credited hours**.

These results support the intended direction, not a claim of proven real-world balance. Real-user shadow-mode data is still required before activation.

### 15.4 Median time to levels

| Profile | Level 5 | Level 10 | Level 20 | Level 30 | Level 40 | Level 50 |
|---|---:|---:|---:|---:|---:|---:|
| Light | 20 d | 73 d | 327 d | 840 d | 1,687 d | Not reached by 1,800 d |
| Normal | 8 d | 29 d | 128 d | 333 d | 673 d | 1,160 d (~3.2 y) |
| High | 5 d | 17 d | 75 d | 193 d | 388 d | 680 d (~1.9 y) |

Long-term figures use 60 users/profile. “Not reached” is not extrapolated.

### 15.5 Limitations

The simulation cannot establish actual user behavior, retention impact, task-estimate honesty, peer-help availability, or how server presence behaves on real Android devices. The task model assumes estimated effort and completion probability distributions. The group model does not model collusion or every network failure mode. Those are handled by backend validation and acceptance tests, not by claiming the simulation proves security.

---

## 16. Required tests and acceptance criteria

### 16.1 Unit and property tests

- Focus curve reference points: 60→48, 120→78, 180→96, 300→108.
- Splitting one credited duration into multiple sessions does not change total focus XP.
- 30 quick tasks earn at most 3 XP.
- Task daily cap never exceeds 40 XP.
- Implausibly instant completion reduces task XP through the dwell factor.
- One task ID can be paid only once, even after reopen/re-complete or duplicate event delivery.
- One anchored 48-hour window can increment streak at most once, regardless of number of sessions.
- A 48-hour window under 20 credited minutes resets the consecutive streak but never removes lifetime XP.
- A qualifying streak milestone replaces that cycle's normal reward.
- Solo and group quality thresholds are identical.
- Daily recurring total never exceeds 180 XP.
- Achievement threshold crossings pay once, including under concurrent/replayed events.
- XP processor failure does not roll back task completion or session completion.

### 16.2 Integration/security tests

- Client cannot insert/update/delete ledger, rules, streak, achievement, or counters.
- User A cannot read User B's ledger, streak, achievements, or private study data.
- Client-supplied `points`, timestamps, durations, user IDs, and task estimate changes cannot directly mint XP.
- Group attendance uses unioned server intervals and cannot double-count simultaneous devices.
- Solo XP is disabled until `personal_study_sessions` sync is deployed and verified.
- Task XP is disabled until estimates and server-owned completion timestamps exist.
- Challenge scoring remains disabled while reward config is null or unapproved.
- Duplicate outbox deliveries are idempotent.
- Caps remain correct under concurrent session completions and multiple devices.

### 16.3 Product acceptance

- Arabic/English, RTL/LTR, dark/light, mobile/tablet/desktop acceptance.
- XP indicator is keyboard accessible and has a localized progressbar label.
- No repeated “still studying” check-in prompts.
- A missed streak never removes XP and never displays guilt-based language.
- With XP disabled or delayed, planner, solo sessions, group sessions, chat, Stories, challenges, and notifications continue to work.

---

## 17. Rollout gates

1. **Migration integrity first:** reconcile the 13 pending repository migrations with the live ledger and local bootstrap. Do not apply them to hosted Supabase based only on this document. The earlier reconciliation report identifies a missing baseline and restored migration sources that require review.
2. **Disposable local validation:** run the full migration chain, SQL tests, RLS tests, and database lint against a disposable local Supabase stack.
3. **Non-production backend validation:** only after the owner explicitly approves the environment and any cost, test the pending migrations on a non-production Supabase branch/project. No branch was created during this review.
4. **Source adapters:** validate group intervals, personal-session sync, planner completion, and timezone boundaries.
5. **Shadow mode:** record calculated awards and zero-reason receipts for at least 14 days without showing XP to users. Compare caps, duplicates, task patterns, session intervals, and group/solo parity.
6. **Tune and approve:** review shadow data, adjust config, and obtain product-owner approval of exact values.
7. **Enable UI:** activate user-visible XP, level, rank, achievements, and cosmetics only after all acceptance tests pass.

---

## 18. Unresolved decisions and recommended defaults

| Decision | Recommended default | Reason |
|---|---|---|
| XP currency | Lifetime XP only; never spendable | Simple, monotone progression; no inflation or purchase pressure. |
| Focus curve | §5.1 | Simulation shows diminishing returns and solo/group parity. |
| Task XP | Enable only after `estimated_minutes` and server completion transition exist | Current planner schema cannot substantiate effort. |
| Task priority multiplier | None in v1 | User-selected priority is not reliable evidence of effort. |
| On-time task bonus | None in v1 | Avoid due-date manipulation and reward only completion/effort. |
| Check-ins | No periodic manual check-ins | Server intervals/heartbeat expiry avoid disrupting studying. |
| Quality session | 40 credited minutes, same for solo/group | Avoid structural social advantage. |
| Streak qualification | ≥20 credited minutes per anchored 48-hour window | Preserves the product's 48-hour cycle and prevents multiple increments per session. |
| Comeback bonus | Remove from v1 | Do not reward absence or complicate streak incentives. |
| Daily-plan bonus | Future | Planner has no `planned_for` snapshot today. |
| Weekly goal XP | Future | Current academic goals are not weekly focus-minute targets. |
| Peer-help XP | Future | Needs a real question/answer/help-ack workflow. |
| Group objective XP | Disabled | Must have contribution attribution and a solo equivalent. |
| Challenge rewards | Disabled | Existing migration explicitly leaves scoring/rewards unapproved. |
| Level curve | §9.2 | Normal profile reaches level 50 in about 3.1 simulated years. |
| Hosted migration rollout | No action until separate explicit approval | 13 unapplied migrations and a known baseline/reconciliation concern. |

---

## 19. Implementation handoff checklist

An implementation agent may begin only after the owner approves this design and the migration-integrity gate. The implementation must:

1. Reconcile and test the existing pending migrations without writing to production.
2. Fix the 48-hour streak window semantics before any XP is paid.
3. Make task completion server-authoritative and add estimate fields.
4. Enable solo focus only after remote personal-session sync is validated.
5. Reuse the existing XP/progression tables; add only the schema refinements in §12.
6. Implement server-side formulas, caps, idempotency, adjustments, outbox processing, and RLS.
7. Seed the approved level/achievement definitions.
8. Build the persistent indicator and full progression surface using existing app localization/theme conventions.
9. Run the test matrix and shadow mode.
10. Never merge to `main`, apply hosted migrations, or deploy without explicit owner approval.

---

## Appendix A — Files inspected

- `docs/IMPLEMENTATION_STATUS.md`
- `docs/DATABASE_MIGRATION_RECONCILIATION.md`
- `docs/ARCHITECTURE.md`
- `features/profile/profile-view.tsx`
- `features/profile/progression-summary.tsx`
- `features/study/sessions/use-sessions.ts`
- `lib/sessions/cloud-repository.ts`
- `features/planner/planner-workspace.tsx`
- `lib/planner/service.ts`
- `features/community/challenges-view.tsx`
- `components/layout/app-shell.tsx`
- `supabase/migrations/20261128220000_phase3_progress_collaboration_foundation.sql`
- `supabase/migrations/20261129090000_private_academic_planner_foundation.sql`
- `supabase/migrations/20261201100000_private_academic_goals.sql`
- `supabase/migrations/20261203140000_harden_progression_rule_access.sql`
- `supabase/migrations/20261203150000_progression_summary_rpc.sql`
- `supabase/migrations/20261203170000_group_session_progress_engine.sql`
- `supabase/migrations/20261203180000_challenge_progress_engine.sql`
- `supabase/migrations/20261203193000_personal_study_session_sync.sql` (migration presence and implementation status)

## Appendix B — Reproduction

Run from `docs/product`:

```bash
python -m unittest -v test_xp_sim.py
python xp_sim.py
```

The simulation writes `xp_simulation_results.json` in the current working directory. The fixed random seeds make the reported synthetic results reproducible.

## 20. Implementation record — 2026-12-04

The v1 design has now been implemented on the isolated branch `feature/xp-economy-implementation`. The implementation is not merged and no hosted Supabase migration has been applied.

### Implemented in the branch

- Planner task effort estimates (1–600 minutes) and server-owned creation/completion timestamps.
- Server-side task XP with quick-task limits, estimated-effort bands, dwell validation, task tapering, a 40 XP daily task cap, and the shared 180 XP recurring daily cap.
- Server-authoritative personal-session state transitions. XP time is derived from server start/pause/resume/complete timestamps; client-supplied timer totals are overwritten.
- Group-session focus time derived from server-owned active timer intervals intersected with participant-presence intervals. Paused and absent time is excluded.
- Personal/group focus-session overlap checks to prevent double-counting across those modes.
- Focus XP tapering and the 300-minute daily credited-focus ceiling.
- Declared session-goal bonuses and quality-session bonuses with daily/weekly limits.
- Anchored 48-hour streak cycles, requiring at least 20 verified focus minutes per cycle. Cycles close through a scheduled server worker; individual sessions do not increment streaks directly.
- One-time task, focus-hour, quality-session, group-session, and streak achievements.
- Level/rank calculation, level progress display, XP history/achievement summary, and a persistent navigation level indicator.
- Idempotent progression outbox processing and server-side reward calculations.

### Code integration points

- `supabase/migrations/20261204103000_xp_economy_v1.sql`
- `supabase/migrations/20261204120000_xp_focus_streak_sessions.sql`
- `lib/planner/service.ts`
- `features/planner/planner-workspace.tsx`
- `features/profile/progression-summary.tsx`
- `features/profile/xp-nav-indicator.tsx`
- `components/layout/app-shell.tsx`

### Verification and deployment state

- GitHub Actions `check` job passed.
- Disposable local Supabase migration/test job passed with 271 pgTAP assertions across 20 SQL test files on the final implementation commit.
- Simulation unit tests are included under `docs/product/test_xp_sim.py`.
- The connected hosted Supabase project was inspected read-only and had 45 applied migrations at inspection time. The implementation branch adds two migrations; do not apply them to the hosted project until the pre-existing migration gap is reconciled and a non-production deployment is approved.
- No production database, repository `main`, deployment, or user data has been changed.

### Remaining acceptance work

- Re-run CI after the latest test additions and inspect the complete result.
- Review the existing hosted migration gap before any deployment. The hosted database is not assumed to match the repository.
- Perform real Android/tablet acceptance for personal timer transitions, shared-session active intervals, Realtime refresh, and the XP UI.
- The study-day timezone currently falls back to UTC; connect a validated user-specific IANA timezone before treating the 04:00 boundary as local time.
- Offline personal sessions without server-recorded start/pause/resume/complete transitions do not receive retrospective XP.
- Multiple simultaneous group sessions are still permitted; intervals are unioned within each session but not across different concurrent sessions. The daily caps bound rewards, but cross-session interval union remains an anti-abuse follow-up.
- Challenge-completion and peer-help XP remain intentionally disabled until their events can be validated without rewarding arbitrary messages or unverified claims.
- Cosmetic reward claims are not part of this v1 implementation; lifetime XP and rank progression remain non-spendable.
