create table public.fabric_manual_provisions (
 id uuid primary key,
 organization_id uuid not null references public.organizations(id),
 month date not null check (extract(day from month)=1 and month >= date '2000-01-01' and month < date '2100-01-01'),
 supplier_label text not null check (length(btrim(supplier_label)) between 1 and 240),
 description text not null check (length(btrim(description)) between 1 and 500),
 amount_cents bigint not null check (amount_cents between 1 and 9999999999),
 created_by uuid not null default auth.uid() references public.profiles(id),
 created_at timestamptz not null default now()
);

create index fabric_manual_provisions_org_month on public.fabric_manual_provisions(organization_id,month,id);
alter table public.fabric_manual_provisions enable row level security;
revoke all on public.fabric_manual_provisions from public,anon,authenticated;
grant select on public.fabric_manual_provisions to authenticated;
grant insert(id,organization_id,month,supplier_label,description,amount_cents) on public.fabric_manual_provisions to authenticated;
grant select,insert on public.fabric_manual_provisions to service_role;

create policy fabric_manual_provisions_read on public.fabric_manual_provisions
 for select to authenticated using (public.fabric_user_has_permission(organization_id,'textiles.inventory.view'));
create policy fabric_manual_provisions_add on public.fabric_manual_provisions
 for insert to authenticated with check (
   created_by=auth.uid()
   and public.fabric_user_has_permission(organization_id,'textiles.inventory.view')
   and public.fabric_user_has_permission(organization_id,'textiles.inventory.manage')
 );
