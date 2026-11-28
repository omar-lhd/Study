# Phase 3 — Live Collaboration, Whiteboard, Gamification & Study Bonds

Status: **Kickoff / repository and backend inspection complete; implementation not yet accepted.**

## Working branch and immutable baseline

- Repository: `omar-lhd/Study`
- Phase 3 branch: `feature/phase-3-live-collaboration-gamification`
- Base branch: `feature/phase-2-premium-study-sessions`
- Base commit: `513346754f2d45c581e83923e113c326f2bd5d62`
- The Phase 2 branch remains unchanged. Do not merge Phase 3 into `main` without explicit approval.
- Supabase project verified: `private-study-community`, ref `qoujujwecszmwcabevmv`, region `eu-central-1`. Never use `ricwadpilkoeqaaxydyf`.

## Evidence-based baseline

### Existing Phase 2 foundation (present in repository / live schema)

- Shared sessions, participants, devices, invitations, events, chat, goals, notes, files, intervals, speaker seats and pause/time-change voting.
- Whiteboard page metadata and elements are persisted in `study_session_whiteboard_pages` and `study_session_whiteboard_elements`.
- Whiteboard UI currently has pen, eraser, text, basic shapes, page navigation, zoom/fit, select/move and soft-delete behavior.
- Session Realtime subscription includes whiteboard pages/elements, goals, notes, chat, events, files and participant/session state.
- Existing whiteboard undo currently removes the latest element authored by the current user; this is not a shared operation history and does not provide collaborative undo/redo semantics.
- Existing canvas renders a cached drawing layer, but the component still refreshes the board data after subscribed changes. Profile identity is stored per element via `created_by`; no dedicated operation/CRDT log was found in the inspected schema.
- Session notes/goals and file sharing are already represented by persisted tables; Phase 3 must extend their collaboration semantics rather than create duplicate parallel stores.

### Confirmed Phase 3 gaps from the live schema inspection

At the time of inspection, the public schema contains no tables for:
- XP ledger / reward source events / configurable reward rules.
- Overall or subject progress aggregates.
- Leaderboard snapshots or ranking preferences.
- Study streak state/history/cycle records.
- Study Bonds, bond missions, bond tiers or shared bond progression.
- Achievement definitions, eligibility progress or award records.
- Teams, team membership, challenges or challenge participation.
- Shared session questions/discussion records.
- Whiteboard operation history / durable undo-redo operation records.

These are schema inspection findings, not a claim that no related code exists anywhere; feature/UI and RPC searches continue before implementation.

## Phase 3 architecture constraints

1. The database is authoritative for authorization, XP, streaks, achievements, challenge completion and bond progression. Never accept client-submitted balances, levels, rank positions, or reward amounts.
2. Use an append-only, idempotent reward ledger. A unique source-event identity must prevent duplicate awards across retries and devices. Reward amounts come only from versioned, server-side configurable rules.
3. Keep rule definitions separate from presentation. Do not invent point weights, level thresholds, multipliers, achievement reward amounts, challenge templates, bond mission definitions, bond tier thresholds or expiry rules.
4. Streak base cycle is **48 hours**. Any grace/recovery window remains configurable and unapproved until explicitly decided. Do not use calendar-day resets.
5. Keep private academic data and private conversation content private by default. Profile progress and leaderboard visibility must honor explicit privacy settings.
6. Whiteboard remains independent of Agora, camera and microphone. Use durable operations and deterministic replay/compaction, with idempotency and server-enforced session membership. Avoid full-canvas React rerenders for pointer movement.
7. Shared workspace writes must be available to authorized participants, not only the session creator.
8. Preserve existing Phase 1/2 data and behavior. Add migrations; do not rewrite or destructively replace existing session tables.
9. Keep Arabic-first/English, RTL/LTR, dark/light, and responsive mobile/tablet/desktop behavior aligned with existing design tokens.

## Workstreams and acceptance gates

### A. Collaborative workspace
- Audit current notes/goals/chat/files schema, RLS, RPCs and Realtime delivery.
- Add shared questions/discussion and contribution/activity records only where the existing schema does not already provide the required semantics.
- Verify concurrent edits, authorization, reconnect and multi-device persistence.

### B. Whiteboard
- Define durable operation envelope: operation ID, board/page ID, actor, operation type, payload, server sequence/version, timestamps and optional undo linkage.
- Enforce operation idempotency and per-session authorization on the server.
- Implement replay/recovery and shared undo/redo semantics; do not call current per-user delete behavior collaborative undo.
- Test concurrent operations and audio-disconnected operation.

### C. XP, progress and leaderboards
- Add versioned configurable reward rules and append-only ledger with unique source event keys.
- Add validated category/source/reason metadata and derived totals.
- Build privacy-aware daily/weekly/monthly/all-time individual and team rankings using a defined timezone policy.
- No numeric weights/thresholds until approved.

### D. Streaks
- Persist current/longest streak, successful cycle, next deadline, history, eligible source and recovery state.
- Implement 48-hour cycle calculations from server timestamps.
- Keep grace duration configurable and disabled/unset until approved.

### E. Teams, challenges, bonds and achievements
- Add secure membership/invitation/participation models and state transitions.
- Add configurable challenge/bond mission definitions and achievement eligibility rules.
- Enforce idempotency, anti-farming limits, privacy, member departure and duplicate-award prevention.

### F. Profile and UI
- Integrate public progress only where the user opted to share it.
- Follow existing Night Desk design tokens, Arabic/English dictionaries, RTL/LTR and dark/light.
- Figma source file/key was not present in the handoff page or repository documentation reviewed during kickoff. Do not invent a Figma reference or finalize a new visual toolbar hierarchy until the actual project design file is identified.

## Numerical and behavioral decisions intentionally left open

- XP weights by activity category and event.
- Level curve and subject-level thresholds.
- Achievement definitions, eligibility thresholds and reward values.
- Team/challenge templates, scoring, duration defaults, completion and reward rules.
- Study Bond mission catalogue, tiers, numeric levels, rewards, deadline/expiry and recovery rules.
- Streak grace/recovery duration beyond the 48-hour base cycle.
- Timezone policy for leaderboard calendar windows.
- Exact whiteboard conflict/undo policy where simultaneous edits target the same object.

## Verification policy

- Run automated unit/property tests for idempotency, concurrent writes, calculations, timezone boundaries, permission checks and state transitions.
- Run `pnpm check` on the Phase 3 branch after implementation changes.
- Inspect Supabase Security and Performance Advisors after migrations.
- Do not report live multi-account/device behavior as verified from build success alone.
- Do not apply Phase 3 migrations to the production Supabase project during the design/implementation pass. Use a dedicated Supabase development branch or wait for explicit deployment approval.
- No Figma visual acceptance, live multi-account acceptance, load test, or APK/device acceptance is claimed by this kickoff document.
