insert into public.permission_catalog(code,module,resource,action,label)
values ('quality.people.summary','quality','people','summary','Consultar o consolidado de Gestão de Pessoas')
on conflict (code) do nothing;

create table private.quality_people_snapshot (
  organization_id uuid not null references public.organizations(id),
  company_code text not null check (btrim(company_code) <> ''),
  employee_number text not null check (btrim(employee_number) <> ''),
  full_name text not null check (btrim(full_name) <> ''),
  department text not null check (btrim(department) <> ''),
  job_title text not null,
  hired_on date not null,
  terminated_on date,
  employment_status text not null,
  schedule_code text,
  snapshot_on date not null,
  valid_until date,
  sex text,
  age_band text,
  age_band_on date,
  imported_at timestamptz not null default statement_timestamp(),
  primary key (organization_id, company_code, employee_number, snapshot_on),
  check (hired_on <= snapshot_on),
  check (terminated_on is null or terminated_on >= hired_on),
  check (valid_until is null or valid_until >= snapshot_on),
  check ((age_band is null) = (age_band_on is null))
);

alter table private.quality_people_snapshot enable row level security;
revoke all on table private.quality_people_snapshot from public, anon, authenticated;

create function public.quality_people_summary() returns jsonb
language sql stable security definer set search_path = '' as $$
  with permitted_orgs as (
    select o.id
    from public.organizations o
    where o.kind = 'gao' and o.active
      and exists (
        select 1 from public.memberships m
        join public.profiles p on p.id = m.profile_id and p.active
        where m.organization_id = o.id and m.profile_id = auth.uid() and m.active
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
$$;

revoke all on function public.quality_people_summary() from public, anon, authenticated;
grant execute on function public.quality_people_summary() to authenticated;
