create table public.fabric_supplier_monthly_provisions (
 organization_id uuid not null references public.organizations(id),
 supplier_label text not null check (length(btrim(supplier_label)) between 1 and 240),
 month date not null check (extract(day from month)=1),
 amount_cents bigint not null check (amount_cents>=0),
 primary key (organization_id,month,supplier_label)
);
alter table public.fabric_supplier_monthly_provisions enable row level security;
revoke all on public.fabric_supplier_monthly_provisions from public,anon,authenticated;
grant select on public.fabric_supplier_monthly_provisions to authenticated;
grant select,insert,update on public.fabric_supplier_monthly_provisions to service_role;
create policy fabric_supplier_provisions_read on public.fabric_supplier_monthly_provisions
 for select to authenticated using (public.fabric_user_has_permission(organization_id,'textiles.inventory.view'));
