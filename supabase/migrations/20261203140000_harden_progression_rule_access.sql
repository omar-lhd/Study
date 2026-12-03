-- Reward configuration is trusted policy, never client-editable.
-- The ledger remains append-only from the client perspective; only trusted
-- operators/service-role workflows may change progression rule values.

alter table public.progression_rule_configs enable row level security;
drop policy if exists progression_rule_configs_authenticated_read on public.progression_rule_configs;
create policy progression_rule_configs_authenticated_read
on public.progression_rule_configs
for select
to authenticated
using (true);

revoke all on public.progression_rule_configs from anon,authenticated;
grant select on public.progression_rule_configs to authenticated;

notify pgrst,'reload schema';
