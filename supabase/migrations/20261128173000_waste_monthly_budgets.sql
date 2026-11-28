create table public.waste_monthly_budgets (
 month date primary key check (extract(day from month)=1),
 ceiling_cents bigint not null check (ceiling_cents between 0 and 99999999999)
);

alter table public.waste_monthly_budgets enable row level security;
revoke all on public.waste_monthly_budgets from public,anon,authenticated;
grant select,insert,update on public.waste_monthly_budgets to authenticated;
create policy waste_budget_read on public.waste_monthly_budgets for select to authenticated
 using (private.access_any_permission(array['chemicals.entries.view','chemicals.dashboard.view','chemicals.entries.manage']));
create policy waste_budget_insert on public.waste_monthly_budgets for insert to authenticated
 with check (private.access_any_permission(array['chemicals.entries.manage']));
create policy waste_budget_update on public.waste_monthly_budgets for update to authenticated
 using (private.access_any_permission(array['chemicals.entries.manage']))
 with check (private.access_any_permission(array['chemicals.entries.manage']));
