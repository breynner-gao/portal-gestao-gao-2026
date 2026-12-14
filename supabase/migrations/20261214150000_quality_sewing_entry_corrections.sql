alter table public.quality_sewing_entries
  add column revision integer not null default 0,
  add column archived_at timestamptz;

create table private.quality_sewing_entry_changes (
  entry_id uuid not null references public.quality_sewing_entries(id),
  revision integer not null,
  actor_id uuid not null,
  changed_at timestamptz not null default now(),
  action text not null check (action in ('edit','archive')),
  before_entry jsonb not null,
  primary key (entry_id,revision)
);
alter table private.quality_sewing_entry_changes enable row level security;
revoke all on private.quality_sewing_entry_changes from public,anon,authenticated;

create function private.quality_sewing_can_manage_entries()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.memberships m
    join public.organizations o on o.id=m.organization_id
    where m.profile_id=auth.uid() and m.active and m.all_units and o.kind='gao' and o.active
      and public.has_organization_permission(m.organization_id,'production.sewing.view')
      and (m.role_name='Administrador Geral'
        or public.has_organization_permission(m.organization_id,'quality.supervision.manage'))
  );
$$;
revoke all on function private.quality_sewing_can_manage_entries() from public,anon;
grant execute on function private.quality_sewing_can_manage_entries() to authenticated;

create or replace function public.quality_sewing_access()
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('write',private.access_any_permission(array['production.sewing.execute']),
    'manage',private.quality_sewing_can_view_team(),'manage_entries',private.quality_sewing_can_manage_entries());
$$;

alter policy sewing_read on public.quality_sewing_entries using (
  archived_at is null and (
    (select private.quality_sewing_can_view_team()) or (
      operator_id=(select auth.uid()) and (select private.access_any_permission(array['production.sewing.execute']))
    )
  )
);

alter policy sewing_insert on public.quality_sewing_entries with check (
  operator_id=(select auth.uid()) and
  (select private.access_any_permission(array['production.sewing.execute'])) and
  revision=0 and archived_at is null
);

create function public.quality_sewing_correct_entry(
  p_id uuid,p_revision integer,p_action text,p_record jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_entry public.quality_sewing_entries;
  saved public.quality_sewing_entries;
  actor uuid := auth.uid();
  new_quantity integer;
  line jsonb;
  repair_total bigint := 0;
begin
  select * into current_entry from public.quality_sewing_entries where id=p_id for update;
  if not found or actor is null or not (
    private.quality_sewing_can_manage_entries() or (
      current_entry.operator_id=actor and
      coalesce(private.access_any_permission(array['production.sewing.execute']),false)
    )
  ) then raise exception 'Você não tem permissão para corrigir esse lançamento.' using errcode='42501'; end if;

  if p_action='archive' and current_entry.archived_at is not null then return to_jsonb(current_entry); end if;
  if current_entry.archived_at is not null or p_revision is distinct from current_entry.revision then
    raise exception 'O lançamento mudou. Atualize o painel e tente novamente.' using errcode='40001';
  end if;

  if p_action='archive' then
    update public.quality_sewing_entries set archived_at=now(),revision=revision+1
    where id=p_id returning * into saved;
  elsif p_action='edit' then
    if jsonb_typeof(p_record) is distinct from 'object'
      or jsonb_typeof(p_record->'details') is distinct from 'object'
      or coalesce(length(btrim(p_record->>'piece_type')),0) not between 1 and 120
      or coalesce(length(p_record->>'lot'),0)>160 or coalesce(length(p_record->>'customer'),0)>160
      or coalesce(p_record->>'quantity','') !~ '^[1-9][0-9]{0,9}$'
      or coalesce(p_record->>'service_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or octet_length((p_record->'details')::text)>32000 then
      raise exception 'Confira a data, a peça e a quantidade do lançamento.';
    end if;
    new_quantity := (p_record->>'quantity')::integer;
    if current_entry.activity='reparo' then
      if jsonb_typeof(p_record->'details'->'repairs') is distinct from 'array' then
        raise exception 'Informe a quantidade por serviço de reparo.';
      end if;
      for line in select value from jsonb_array_elements(p_record->'details'->'repairs') loop
        if coalesce(line->>'quantity','') !~ '^[1-9][0-9]{0,9}$'
          or coalesce(line->>'service','') not in ('Bainha','Costura','Remendo','Troca de componente','Outro') then
          raise exception 'Confira o serviço e a quantidade em cada linha de reparo.';
        end if;
        repair_total := repair_total+(line->>'quantity')::integer;
      end loop;
      if repair_total<>new_quantity then raise exception 'A soma dos serviços precisa corresponder à quantidade de peças.'; end if;
    end if;
    update public.quality_sewing_entries set service_date=(p_record->>'service_date')::date,
      piece_type=btrim(p_record->>'piece_type'),quantity=new_quantity,lot=nullif(btrim(p_record->>'lot'),''),
      customer=nullif(btrim(p_record->>'customer'),''),details=p_record->'details',revision=revision+1
    where id=p_id returning * into saved;
  else
    raise exception 'Ação de Costura inválida.';
  end if;

  insert into private.quality_sewing_entry_changes(entry_id,revision,actor_id,action,before_entry)
  values(p_id,saved.revision,actor,p_action,to_jsonb(current_entry));
  return to_jsonb(saved);
end;
$$;
revoke all on function public.quality_sewing_correct_entry(uuid,integer,text,jsonb) from public,anon;
grant execute on function public.quality_sewing_correct_entry(uuid,integer,text,jsonb) to authenticated;
