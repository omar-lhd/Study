# Database migration reconciliation

## Scope and safety

- Verified hosted project: `private-study-community`, ref `qoujujwecszmwcabevmv`.
- This review used project metadata, the migration ledger and schema metadata only. No SQL migration, data write, reset, or deployment was run against the hosted project.
- The only listed Supabase branch is `main`; no separate disposable development branch exists. Creating a Supabase branch can incur compute charges, so none was created.

## Findings from the live migration ledger

The hosted ledger contains 45 applied migrations, ending at `20261127151514`. The repository contained 43 migration files before version reconciliation:

- All 45 applied migration names now have matching SQL files in the repository. The 39 mismatched tracked filenames were renamed to the exact hosted ledger versions while preserving their SQL blob contents.
- Five previously missing applied migration sources were restored verbatim from the hosted `supabase_migrations.schema_migrations.statements` ledger using a read-only query:
  - `20261125145650_secure_admin_code_values`
  - `20261125150248_add_invite_code_tier`
  - `20261126143954_phase2_shared_study_sessions`
  - `20261126144046_phase2_session_hardening`
  - `20261126144538_phase2_community_membership_scope`
- Three repository migrations are not in the hosted ledger and remain unapplied:
  - `20261128220000_phase3_progress_collaboration_foundation`
  - `20261129090000_private_academic_planner_foundation`
  - `20261201100000_private_academic_goals`

## Missing baseline

The earliest tracked Phase 1 migration alters `public.profiles` and relies on the original tables `profiles`, `study_groups`, `group_members` and `invite_codes`. No hosted migration creates that original schema. A local-only bootstrap was reconstructed from read-only catalog metadata and saved as `supabase/local-bootstrap.sql`; it is deliberately outside `supabase/migrations` so it cannot be applied to the hosted project.

The Phase 1 identity migration was moved to the exact hosted ledger version, before member-avatar Storage. CI now temporarily holds the tracked migrations, starts a disposable Supabase stack without applying them, loads the local-only baseline, restores the migration chain, applies all 48 tracked migrations, and runs the database linter. This workflow is isolated from the hosted project; the result is still pending.

## Required before any hosted migration

1. Recover or reconstruct the exact initial baseline migration from a trusted source.
2. Recover the five missing applied migration SQL files; do not replace them with guessed stubs.
3. Confirm that the tracked SQL matches the actual hosted schema, functions, constraints, grants, RLS policies, triggers, Storage policies and Realtime publication.
4. Re-run local `supabase db reset --local` and `supabase db lint --local` from a clean disposable database.
5. Only after that review, consider any hosted migration as a separate explicitly approved action.

Until these steps pass, applying the three pending academic/Phase 3 migrations to the hosted project would be unsafe. Existing user data has been preserved.
