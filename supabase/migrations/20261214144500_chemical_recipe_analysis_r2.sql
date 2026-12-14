create table private.chemical_recipe_r2_catalog (
  id text primary key,
  data jsonb not null
);
revoke all on private.chemical_recipe_r2_catalog from public,anon,authenticated;

create table public.chemical_recipe_r2_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  unit_id uuid not null references public.units,
  recipe_id text not null,
  source text not null check (source in ('Vision','LavNet')),
  load_id text not null,
  load_snapshot jsonb not null,
  created_by uuid not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  status text not null default 'open' check (status in ('open','completed','interrupted')),
  revision integer not null default 0,
  capture jsonb not null default '{}',
  photo_path text,
  review jsonb,
  unique(organization_id,source,load_id)
);

create table public.chemical_recipe_r2_revisions (
  session_id uuid not null references public.chemical_recipe_r2_sessions,
  revision integer not null,
  actor_id uuid not null,
  changed_at timestamptz not null default now(),
  snapshot jsonb not null,
  primary key(session_id,revision)
);

create function private.recipe_r2_can_read(p_org uuid,p_unit uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.units where id=p_unit and organization_id=p_org and active)
    and coalesce(private.chemical_analysis_allowed(p_org,p_unit,array[
    'production.analyses.view','production.analyses.execute','production.analyses.manage',
    'production.analyses.parameters','production.analyses.review']),false);
$$;
create function private.recipe_r2_can_write(p_org uuid,p_unit uuid,p_author uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.units where id=p_unit and organization_id=p_org and active)
    and (coalesce(private.chemical_analysis_allowed(p_org,p_unit,array['production.analyses.manage']),false)
      or (auth.uid()=p_author and coalesce(private.chemical_analysis_allowed(p_org,p_unit,array['production.analyses.execute']),false)));
$$;

revoke all on function private.recipe_r2_can_read(uuid,uuid),private.recipe_r2_can_write(uuid,uuid,uuid) from public,anon;
grant execute on function private.recipe_r2_can_read(uuid,uuid),private.recipe_r2_can_write(uuid,uuid,uuid) to authenticated;

alter table public.chemical_recipe_r2_sessions enable row level security;
alter table public.chemical_recipe_r2_revisions enable row level security;
revoke all on public.chemical_recipe_r2_sessions,public.chemical_recipe_r2_revisions from public,anon,authenticated;
grant select on public.chemical_recipe_r2_sessions,public.chemical_recipe_r2_revisions to authenticated;
create policy recipe_r2_session_read on public.chemical_recipe_r2_sessions for select to authenticated
  using(private.recipe_r2_can_read(organization_id,unit_id));
create policy recipe_r2_revision_read on public.chemical_recipe_r2_revisions for select to authenticated
  using(exists(select 1 from public.chemical_recipe_r2_sessions s where s.id=session_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chemical-recipe-r2-evidence','chemical-recipe-r2-evidence',false,10485760,array['image/jpeg','image/png','image/webp']);
create policy recipe_r2_photo_read on storage.objects for select to authenticated using (
  bucket_id='chemical-recipe-r2-evidence' and exists(
    select 1 from public.chemical_recipe_r2_sessions s
    where split_part(objects.name,'/',1)=s.organization_id::text and split_part(objects.name,'/',2)=s.id::text
    and (s.photo_path=objects.name or exists(
      select 1 from public.chemical_recipe_r2_revisions r where r.session_id=s.id and r.snapshot->>'photo_path'=objects.name
    ) or (s.status='open' and private.recipe_r2_can_write(s.organization_id,s.unit_id,s.created_by)))
  )
);
create policy recipe_r2_photo_insert on storage.objects for insert to authenticated with check (
  bucket_id='chemical-recipe-r2-evidence' and objects.name ~ '^[0-9a-f-]+/[0-9a-f-]+/[0-9a-f-]{36}\.(jpg|png|webp)$'
  and exists(select 1 from public.chemical_recipe_r2_sessions s where s.status='open'
    and split_part(objects.name,'/',1)=s.organization_id::text and split_part(objects.name,'/',2)=s.id::text
    and private.recipe_r2_can_write(s.organization_id,s.unit_id,s.created_by))
);

create function public.chemical_recipe_r2_reference(p_org uuid,p_unit uuid,p_key text,p_week text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare payload jsonb;
begin
  if auth.uid() is null or not private.recipe_r2_can_read(p_org,p_unit)
     or not exists(select 1 from public.units where id=p_unit and name='GAO LAVANDERIA') then
    raise exception 'Sem acesso à referência de receitas desta unidade.' using errcode='42501';
  end if;
  if p_key='catalog' then
    select jsonb_agg(data - 'phases' - 'loads' order by data->>'equipment',data->>'machine',(data->>'number')::integer)
    into payload from private.chemical_recipe_r2_catalog where id<>'LMS';
    return coalesce(payload,'[]');
  end if;
  select data into payload from private.chemical_recipe_r2_catalog where id=p_key;
  if p_key='LMS' or payload is null then return payload; end if;
  return (payload-'loads') || jsonb_build_object(
    'weeks',(select coalesce(jsonb_agg(week order by week desc),'[]') from
      (select distinct l->>'week' week from jsonb_array_elements(payload->'loads') l) distinct_weeks),
    'loads',(select coalesce(jsonb_agg(l order by l->>'date' desc),'[]') from jsonb_array_elements(payload->'loads') l where l->>'week'=p_week)
  );
end;
$$;

create function public.chemical_recipe_r2_open(p_org uuid,p_unit uuid,p_recipe text,p_load text)
returns public.chemical_recipe_r2_sessions language plpgsql security definer set search_path='' as $$
declare
  recipe jsonb;
  selected_load jsonb;
  saved public.chemical_recipe_r2_sessions;
begin
  if auth.uid() is null or not private.recipe_r2_can_write(p_org,p_unit,auth.uid())
     or not exists(select 1 from public.units where id=p_unit and name='GAO LAVANDERIA') then
    raise exception 'Sem autorização para iniciar coleta nesta unidade.' using errcode='42501';
  end if;
  select data into recipe from private.chemical_recipe_r2_catalog where id=p_recipe and id<>'LMS';
  select l into selected_load from jsonb_array_elements(recipe->'loads') l where l->>'id'=p_load;
  if selected_load is null then raise exception 'A carga não pertence à receita de origem.'; end if;
  insert into public.chemical_recipe_r2_sessions(organization_id,unit_id,recipe_id,source,load_id,load_snapshot,created_by)
  values(p_org,p_unit,p_recipe,recipe->>'source',p_load,selected_load,auth.uid())
  on conflict(organization_id,source,load_id) do nothing returning * into saved;
  if found then
    insert into public.chemical_recipe_r2_revisions(session_id,revision,actor_id,snapshot)
    values(saved.id,0,auth.uid(),to_jsonb(saved));
  else
    select * into saved from public.chemical_recipe_r2_sessions
    where organization_id=p_org and source=recipe->>'source' and load_id=p_load;
    if saved.unit_id<>p_unit or saved.recipe_id<>p_recipe then
      raise exception 'A carga já está vinculada a uma sessão.' using errcode='42501';
    end if;
  end if;
  return saved;
end;
$$;

create function public.chemical_recipe_r2_save(
 p_id uuid,p_revision integer,p_status text,p_capture jsonb,p_photo text,p_request uuid
) returns public.chemical_recipe_r2_sessions language plpgsql security definer set search_path='' as $$
declare
  saved public.chemical_recipe_r2_sessions;
  storage_file jsonb;
  values_at_point jsonb;
  measurement jsonb;
  k text;
  analyte text;
  reading numeric;
  points text[] := array['initial','wash','bleachStart','bleachMiddle','bleachEnd','rinse','finish'];
begin
  select * into saved from public.chemical_recipe_r2_sessions where id=p_id for update;
  if not found or auth.uid() is null or not private.recipe_r2_can_write(saved.organization_id,saved.unit_id,saved.created_by) then
    raise exception 'Sem autorização para editar esta coleta.' using errcode='42501';
  end if;
  if p_request is not null and exists(select 1 from public.chemical_recipe_r2_revisions
    where session_id=p_id and snapshot->>'request'=p_request::text and actor_id=auth.uid()) then
    return saved;
  end if;
  if saved.revision<>p_revision or saved.status<>'open' then
    raise exception 'A coleta foi atualizada. Reabra a sessão antes de gravar novamente.' using errcode='40001';
  end if;
  if p_request is null or p_status is null or p_status not in ('open','completed','interrupted')
     or p_capture is null or jsonb_typeof(p_capture)<>'object' or octet_length(p_capture::text)>50000 then
    raise exception 'Coleta inválida.';
  end if;
  if p_status='interrupted' and nullif(btrim(p_capture->>'reason'),'') is null then
    raise exception 'Informe o motivo da interrupção.';
  end if;
  if exists(select 1 from jsonb_object_keys(coalesce(p_capture->'points','{}')) item where not item=any(points)) then
    raise exception 'Ponto de coleta inválido.';
  end if;
  foreach k in array points loop
    values_at_point := p_capture->'points'->k;
    if values_at_point is null then continue; end if;
    if jsonb_typeof(values_at_point)<>'object' then raise exception 'Leitura de banho inválida.'; end if;
    if nullif(btrim(values_at_point->>'skip'),'') is not null and
       exists(select 1 from unnest(array['ph','alk','oxygen']) as a(name) where values_at_point->a.name->>'value' is not null) then
       raise exception 'Uma etapa N/A não pode conter leituras.';
    end if;
    foreach analyte in array array['ph','alk','oxygen'] loop
      measurement := values_at_point->analyte;
      if measurement is null then continue; end if;
      if jsonb_typeof(measurement)<>'object' then raise exception 'Leitura inválida.'; end if;
      if coalesce(measurement->>'na','false')='true' then
        if nullif(btrim(measurement->>'reason'),'') is null or measurement->>'value' is not null then
          raise exception 'Informe a justificativa do ensaio N/A e deixe a leitura em branco.';
        end if;
      elsif measurement->>'value' is not null then
        if jsonb_typeof(measurement->'value')<>'number' or nullif(btrim(values_at_point->>'method'),'') is null then
          raise exception 'Informe o método de cada momento com leitura.';
        end if;
        reading := (measurement->>'value')::numeric;
        if reading<0 or (analyte='ph' and reading>14) then
          raise exception 'Leitura fora dos limites do campo.';
        end if;
      end if;
    end loop;
  end loop;
  if p_capture->'cloth'->>'ph' is not null and
     (jsonb_typeof(p_capture->'cloth'->'ph') <> 'number' or (p_capture->'cloth'->>'ph')::numeric not between 0 and 14) then
    raise exception 'pH final inválido.';
  end if;
  if p_status='completed' and (
    p_capture->'cloth'->>'ph' is null or nullif(btrim(p_capture->'cloth'->>'sample'),'') is null
    or nullif(btrim(p_capture->'cloth'->>'method'),'') is null
  ) then raise exception 'Informe pH final, amostra e método para concluir a coleta.'; end if;
  if p_photo is not null then
    if p_capture->'cloth'->>'ph' is null or nullif(btrim(p_capture->'cloth'->>'sample'),'') is null then
      raise exception 'Identifique a amostra e o pH final da roupa para vincular a foto.';
    end if;
    if split_part(p_photo,'/',1)<>saved.organization_id::text or split_part(p_photo,'/',2)<>saved.id::text then
      raise exception 'A foto precisa pertencer a esta coleta.';
    end if;
    if exists(
      select 1 from public.chemical_recipe_r2_revisions r
      where r.session_id=p_id and r.snapshot->>'photo_path'=p_photo
        and r.snapshot #>> '{capture,cloth,sample}' is distinct from p_capture #>> '{cloth,sample}'
    ) then raise exception 'Esta foto já está vinculada a outra amostra da coleta.'; end if;
    select metadata into storage_file from storage.objects where bucket_id='chemical-recipe-r2-evidence' and name=p_photo;
    if not found or coalesce(storage_file->>'mimetype','') not in ('image/jpeg','image/png','image/webp')
       or coalesce(storage_file->>'size','') !~ '^[0-9]+$' or (storage_file->>'size')::numeric not between 1 and 10485760 then
      raise exception 'O arquivo privado ainda não foi confirmado. Reenvie a foto.';
    end if;
  end if;
  update public.chemical_recipe_r2_sessions set status=p_status,capture=p_capture,photo_path=p_photo,
    closed_at=case when p_status='open' then null else now() end,revision=revision+1
    where id=p_id returning * into saved;
  insert into public.chemical_recipe_r2_revisions(session_id,revision,actor_id,snapshot)
    values(saved.id,saved.revision,auth.uid(),to_jsonb(saved)||jsonb_build_object('request',p_request));
  return saved;
end;
$$;

create function public.chemical_recipe_r2_review(p_id uuid,p_revision integer,p_opinion text)
returns public.chemical_recipe_r2_sessions language plpgsql security definer set search_path='' as $$
declare saved public.chemical_recipe_r2_sessions;
begin
  select * into saved from public.chemical_recipe_r2_sessions where id=p_id for update;
  if not found or auth.uid() is null or not coalesce(private.chemical_analysis_allowed(saved.organization_id,saved.unit_id,array['production.analyses.review','production.analyses.manage']),false) then
    raise exception 'Sem autorização de revisão técnica.' using errcode='42501';
  end if;
  if saved.status='open' or saved.revision<>p_revision or nullif(btrim(p_opinion),'') is null or length(p_opinion)>3000 then
    raise exception 'Conclua a coleta e informe um parecer usando a versão atual.';
  end if;
  update public.chemical_recipe_r2_sessions set review=jsonb_build_object('opinion',btrim(p_opinion),'actor',auth.uid(),'at',now()),
    revision=revision+1 where id=p_id returning * into saved;
  insert into public.chemical_recipe_r2_revisions values(saved.id,saved.revision,auth.uid(),now(),to_jsonb(saved));
  return saved;
end;
$$;

revoke all on function public.chemical_recipe_r2_reference(uuid,uuid,text,text),
 public.chemical_recipe_r2_open(uuid,uuid,text,text),public.chemical_recipe_r2_save(uuid,integer,text,jsonb,text,uuid),
 public.chemical_recipe_r2_review(uuid,integer,text) from public,anon;
grant execute on function public.chemical_recipe_r2_reference(uuid,uuid,text,text),
 public.chemical_recipe_r2_open(uuid,uuid,text,text),public.chemical_recipe_r2_save(uuid,integer,text,jsonb,text,uuid),
 public.chemical_recipe_r2_review(uuid,integer,text) to authenticated;
