-- Entries have no unit key. Team access keeps the existing all-unit gate;
-- a scoped operator may register and read only their own entries.
create function private.quality_sewing_can_view_team()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.memberships m
    join public.organizations o on o.id=m.organization_id
    where m.profile_id=auth.uid() and m.active and m.all_units and o.kind='gao' and o.active
      and public.has_organization_permission(m.organization_id,'production.sewing.view')
  );
$$;
revoke all on function private.quality_sewing_can_view_team() from public,anon;
grant execute on function private.quality_sewing_can_view_team() to authenticated;

create or replace function public.quality_sewing_access()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('write',private.access_any_permission(array['production.sewing.execute']),
    'manage',private.quality_sewing_can_view_team());
$$;
alter policy sewing_read on public.quality_sewing_entries using (
  (select private.quality_sewing_can_view_team()) or (
    operator_id=(select auth.uid()) and (select private.access_any_permission(array['production.sewing.execute']))
  )
);
alter policy sewing_history_read on public.quality_sewing_history
  using ((select private.quality_sewing_can_view_team()));
alter policy sewing_history_operator_links_read on public.quality_sewing_history_operator_links
  using ((select private.quality_sewing_can_view_team()));

create or replace function private.quality_sewing_operator_names()
returns table (id uuid,label text) language sql stable security definer set search_path='' as $$
  select p.id,coalesce(nullif(btrim(p.full_name),''),nullif(btrim(p.username),''),'Nome não cadastrado')
  from public.profiles p where auth.uid() is not null and (
    p.id=auth.uid() and (private.access_any_permission(array['production.sewing.execute']) or private.quality_sewing_can_view_team())
    or private.quality_sewing_can_view_team() and (
      exists(select 1 from public.quality_sewing_entries e where e.operator_id=p.id)
      or exists(select 1 from public.quality_sewing_history_operator_links h where h.operator_id=p.id)
    )
  );
$$;
