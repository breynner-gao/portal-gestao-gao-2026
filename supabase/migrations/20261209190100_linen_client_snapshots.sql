-- Current RFID report with customer identifiers for split dimensioning.
create table public.linen_client_snapshots (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  file_name text not null default '',
  as_of date not null,
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid() references public.profiles(id)
);
alter table public.linen_client_snapshots enable row level security;
revoke all on public.linen_client_snapshots from public, anon, authenticated;
grant select, insert, update on public.linen_client_snapshots to authenticated;
create policy linen_client_snapshots_read on public.linen_client_snapshots
for select to authenticated
using (public.fabric_user_has_permission(organization_id, 'textiles.inventory.view'));
create policy linen_client_snapshots_insert on public.linen_client_snapshots
for insert to authenticated
with check (
  public.fabric_user_has_permission(organization_id, 'textiles.inventory.manage')
  or public.fabric_user_has_permission(organization_id, 'textiles.production.manage')
);
create policy linen_client_snapshots_update on public.linen_client_snapshots
for update to authenticated
using (
  public.fabric_user_has_permission(organization_id, 'textiles.inventory.manage')
  or public.fabric_user_has_permission(organization_id, 'textiles.production.manage')
)
with check (
  public.fabric_user_has_permission(organization_id, 'textiles.inventory.manage')
  or public.fabric_user_has_permission(organization_id, 'textiles.production.manage')
);
