begin;
do $$begin if (select system_identifier from pg_control_system())::text <> '7720369675150186069' then raise exception 'Somente homologação';end if;end$$;
create or replace function public.gao_hr_access() returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.memberships m join public.profiles p on p.id=m.profile_id and p.active
join public.organizations o on o.id=m.organization_id and o.active and o.kind='gao'
where m.profile_id=auth.uid() and m.active and m.role_name in ('Administrador Geral','Administrador','Gestor','Gerência','Gerencia','RH','Recursos Humanos')
and (m.role_name='Administrador Geral' or (m.all_units and exists(select 1 from public.member_permissions mp where mp.membership_id=m.id and mp.permission_code='quality.people.summary' and mp.allowed))));
$$;
revoke all on function public.gao_hr_access() from public,anon;grant execute on function public.gao_hr_access() to authenticated;
CREATE OR REPLACE FUNCTION public.quality_people_summary()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with permitted_orgs as (
    select o.id
    from public.organizations o
    where o.kind = 'gao' and o.active
      and exists (
        select 1 from public.memberships m
        join public.profiles p on p.id = m.profile_id and p.active
        where m.organization_id = o.id and m.profile_id = auth.uid() and m.active
          and m.role_name in ('Administrador Geral','Administrador','Gestor','Gerência','Gerencia','RH','Recursos Humanos')
          and (m.role_name = 'Administrador Geral' or (
            m.all_units and exists (
              select 1 from public.member_permissions mp
              where mp.membership_id = m.id
                and mp.permission_code = 'quality.people.summary' and mp.allowed
            )
          ))
      )
  ),
  snapshots as (
    select s.organization_id, max(s.snapshot_on) as snapshot_on
    from private.quality_people_snapshot s join permitted_orgs o on o.id = s.organization_id
    group by s.organization_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'organization_id', o.id,
    'snapshot_on', latest.snapshot_on,
    'imported_at', (
      select max(s.imported_at) from private.quality_people_snapshot s
      where s.organization_id = o.id and s.snapshot_on = latest.snapshot_on
    ),
    'departments', (
      select coalesce(jsonb_agg(jsonb_build_object('name', t.department, 'employees', t.total) order by t.department), '[]'::jsonb)
      from (
        select s.department, count(*) as total from private.quality_people_snapshot s
        where s.organization_id = o.id and s.snapshot_on = latest.snapshot_on
        group by s.department
      ) t
    )
  ) order by o.id), '[]'::jsonb)
  from permitted_orgs o
  left join snapshots latest on latest.organization_id = o.id;
$function$;

commit;
