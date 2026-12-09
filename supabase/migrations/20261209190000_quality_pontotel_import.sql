create table private.quality_pontotel_loads (
  organization_id uuid not null references public.organizations(id),
  fingerprint text not null,
  data jsonb not null,
  validation jsonb not null,
  imported_by uuid not null references public.profiles(id),
  imported_at timestamptz not null default clock_timestamp(),
  primary key (organization_id,fingerprint)
);
alter table private.quality_pontotel_loads enable row level security;
revoke all on private.quality_pontotel_loads from public,anon,authenticated;

create function private.quality_pontotel_nominal(p_org uuid) returns boolean
language sql security definer stable set search_path='' as $$
  select exists (
    select 1 from public.memberships m
    join public.organizations o on o.id=m.organization_id and o.kind='gao' and o.active
    join public.profiles p on p.id=m.profile_id and p.active
    where m.organization_id=p_org and p.id=auth.uid() and m.active and m.role_name='Administrador Geral'
  );
$$;
revoke all on function private.quality_pontotel_nominal(uuid) from public,anon,authenticated;

create function private.quality_pontotel_people(p_org uuid)
returns table(empresa_codigo text,matricula text,nome text,departamento text,admissao date)
language sql stable set search_path='' as $$
  select company_code,employee_number,full_name,department,hired_on
  from private.quality_people_snapshot
  where organization_id=p_org and snapshot_on=date '2026-12-04';
$$;
revoke all on function private.quality_pontotel_people(uuid) from public,anon,authenticated;

create function private.quality_pontotel_kind(row_data jsonb) returns text
language sql immutable set search_path='' as $$
  select case
    when upper(trim(coalesce(row_data->>'classificacao_apurada',row_data->>'classificacao',row_data->>'tipo',''))) ~ 'D[ÉE]FICIT'
      or upper(trim(coalesce(row_data->>'tipo_origem','')))='HORAS DE ATRASO' then 'deficit'
    when upper(coalesce(row_data->>'classificacao_apurada',row_data->>'classificacao',row_data->>'tipo',row_data->>'tipo_origem','')) like '%ATESTADO%' then 'atestado_dia'
    when upper(concat_ws(' ',row_data->>'classificacao_apurada',row_data->>'classificacao',row_data->>'tipo_origem',row_data->>'tipo',row_data->>'status_apuracao')) ~ 'FALTA|PENDENTE' then 'falta_pendente'
    else 'indefinido' end;
$$;
revoke all on function private.quality_pontotel_kind(jsonb) from public,anon,authenticated;

create function public.quality_pontotel_import(p_org uuid,p_data jsonb,p_commit boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  summary jsonb;
  v_fingerprint text;
  file record;
  inserted integer;
begin
  if not private.quality_pontotel_nominal(p_org) then raise exception 'Acesso restrito.' using errcode='42501'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>14000000 then raise exception 'Pacote inválido ou acima do limite.'; end if;
  for file in select * from (values ('cadastro.csv',21),('jornada_diaria.csv',4950),('ocorrencias.csv',237),
    ('contexto_jornada.csv',null),('apontamentos_pontotel.csv',6916),('correspondencia_pontotel.csv',21)) f(name,expected)
  loop
    if jsonb_typeof(p_data->file.name) is distinct from 'array' then raise exception 'Arquivo obrigatório ausente: %.',file.name; end if;
    if file.expected is not null and jsonb_array_length(p_data->file.name)<>file.expected then raise exception 'Total divergente: %.',file.name; end if;
  end loop;
  if jsonb_typeof(p_data->'resumo_extracao.json') is distinct from 'object' or p_data->'resumo_extracao.json'='{}'::jsonb
    or jsonb_typeof(p_data->'validacao_importacao.json') is distinct from 'object' or p_data->'validacao_importacao.json'='{}'::jsonb
  then raise exception 'Inclua os dois JSONs de controle preenchidos.'; end if;
  if (p_data->'validacao_importacao.json') @> '{"validado":false}'::jsonb then raise exception 'O JSON sinaliza falha de validação.'; end if;

  if (select count(*) from private.quality_pontotel_people(p_org))<>21 then raise exception 'O cadastro-base precisa conter os 21 funcionários.'; end if;
  if exists(
    select 1 from jsonb_array_elements(p_data->'cadastro.csv') x
    left join private.quality_pontotel_people(p_org) p on p.empresa_codigo=x->>'empresa_codigo' and p.matricula=x->>'matricula'
    where p.matricula is null or p.admissao::text is distinct from x->>'admissao'
      or upper(p.departamento) is distinct from upper(x->>'departamento')
      or upper(p.nome) is distinct from upper(x->>'nome')
      or x->>'vigencia_inicio' is distinct from '2026-12-04'
  ) or (select count(distinct (x->>'empresa_codigo',x->>'matricula')) from jsonb_array_elements(p_data->'cadastro.csv') x)<>21
  then raise exception 'Cadastro divergente ou com vínculo repetido.'; end if;

  if (select count(distinct (x->>'empresa_codigo',x->>'matricula')) from jsonb_array_elements(p_data->'correspondencia_pontotel.csv') x)<>21
    or exists(select 1 from jsonb_array_elements(p_data->'correspondencia_pontotel.csv') x
      where not exists(select 1 from private.quality_pontotel_people(p_org) p
        where p.empresa_codigo=x->>'empresa_codigo' and p.matricula=x->>'matricula'))
  then raise exception 'A correspondência deve identificar os mesmos 21 vínculos.'; end if;

  if exists(
    select 1 from jsonb_array_elements(p_data->'jornada_diaria.csv') x
    left join private.quality_pontotel_people(p_org) p on p.empresa_codigo=x->>'empresa_codigo' and p.matricula=x->>'matricula'
    where p.matricula is null or p.matricula in ('10','264')
      or (x->>'data') !~ '^\d{4}-\d{2}-\d{2}$' or (x->>'data') is null
      or (x->>'data')::date not between greatest(p.admissao,date '2026-01-01') and date '2026-12-04'
      or (x->>'minutos_previstos' is not null and
        (x->>'minutos_previstos'<>'0' or upper(trim(coalesce(x->>'situacao_dia',''))) <> 'FOLGA'))
      or (upper(trim(coalesce(x->>'situacao_dia','')))='FOLGA' and x->>'minutos_previstos' is distinct from '0')
      or (x->>'minutos_trabalhados') !~ '^\d+$'
  ) or (select count(distinct (x->>'empresa_codigo',x->>'matricula',x->>'data')) from jsonb_array_elements(p_data->'jornada_diaria.csv') x)<>4950
  then raise exception 'Jornada com data, vínculo, minutos previstos ou duplicidade incompatíveis.'; end if;

  if exists (
    select 1 from private.quality_pontotel_people(p_org) p
    left join lateral (select count(*) n from jsonb_array_elements(p_data->'jornada_diaria.csv') x
      where x->>'empresa_codigo'=p.empresa_codigo and x->>'matricula'=p.matricula) j on true
    where p.matricula not in ('10','264') and j.n<>date '2026-12-04'-greatest(p.admissao,date '2026-01-01')+1
  ) then raise exception 'A série diária tem lacuna ou extrapola a admissão.'; end if;

  if exists(
    select 1 from jsonb_array_elements(p_data->'ocorrencias.csv') x
    where not exists(select 1 from jsonb_array_elements(p_data->'jornada_diaria.csv') j
      where (j->>'empresa_codigo',j->>'matricula',j->>'data')=(x->>'empresa_codigo',x->>'matricula',x->>'data'))
      or (private.quality_pontotel_kind(x)='atestado_dia' and x->>'minutos' is not null)
      or (x->>'minutos') !~ '^\d+$'
  ) then raise exception 'Ocorrência sem jornada correspondente ou com minutos incompatíveis.'; end if;

  with cases as (select x,private.quality_pontotel_kind(x) kind from jsonb_array_elements(p_data->'ocorrencias.csv') x)
  select jsonb_build_object(
    'cadastros',21,'vinculos_localizados',19,'jornadas',4950,'ocorrencias',237,'apontamentos',6916,
    'contexto',jsonb_array_length(p_data->'contexto_jornada.csv'),
    'deficits',count(*) filter(where kind='deficit'),
    'atestados_dias',count(distinct (x->>'empresa_codigo',x->>'matricula',x->>'data')) filter(where kind='atestado_dia'),
    'faltas_pendentes',count(*) filter(where kind='falta_pendente')
  ) into summary from cases;
  if not summary @> '{"deficits":181,"atestados_dias":44,"faltas_pendentes":12}'::jsonb then
    raise exception 'Classificação divergente: esperados 181 déficits, 44 dias rotulados de atestado e 12 referências pendentes a falta.';
  end if;

  v_fingerprint:=md5(p_data::text);
  if not coalesce(p_commit,false) then return summary||jsonb_build_object('status','validado','fingerprint',v_fingerprint); end if;
  insert into private.quality_pontotel_loads(organization_id,fingerprint,data,validation,imported_by)
    values(p_org,v_fingerprint,p_data,summary,auth.uid()) on conflict do nothing;
  get diagnostics inserted=row_count;
  if inserted=0 and not exists(select 1 from private.quality_pontotel_loads l
    where l.organization_id=p_org and l.fingerprint=v_fingerprint and l.data=p_data)
  then raise exception 'Conflito na identificação da carga.'; end if;
  return summary||jsonb_build_object('status',case when inserted=1 then 'importado' else 'ja_importado' end,'fingerprint',v_fingerprint);
end;
$$;

create function public.quality_pontotel_detail(p_org uuid,p_company text default null,p_employee text default null,
  p_department text default null,p_start date default '2026-01-01',p_end date default '2026-12-04') returns jsonb
language plpgsql security definer stable set search_path='' as $$
declare batch private.quality_pontotel_loads;
begin
  if not private.quality_pontotel_nominal(p_org) then return jsonb_build_object('authorized',false); end if;
  if p_start is null or p_end is null or p_start<date '2026-01-01' or p_end>date '2026-12-31' or p_end<p_start then
    raise exception 'Selecione um período válido de 2026.';
  end if;
  select * into batch from private.quality_pontotel_loads l where l.organization_id=p_org order by l.imported_at desc limit 1;
  return (
    with roster as (
      select p.*,case when batch.fingerprint is null then 'Aguardando carga'
        when p.matricula in ('10','264') then 'Ponto não localizado' else 'Localizado · provisório' end status
      from private.quality_pontotel_people(p_org) p
    ), selected as (
      select * from roster p where (p_department is null or p.departamento=p_department)
        and (p_employee is null or (p.empresa_codigo,p.matricula)=(p_company,p_employee))
    ), days as (
      select x from jsonb_array_elements(batch.data->'jornada_diaria.csv') x
      join selected p on p.empresa_codigo=x->>'empresa_codigo' and p.matricula=x->>'matricula'
      where (x->>'data')::date between p_start and p_end
    ), occurrences as (
      select x,private.quality_pontotel_kind(x) kind from jsonb_array_elements(batch.data->'ocorrencias.csv') x
      join selected p on p.empresa_codigo=x->>'empresa_codigo' and p.matricula=x->>'matricula'
      where (x->>'data')::date between p_start and p_end
    )
    select jsonb_build_object(
      'authorized',true,'imported_at',batch.imported_at,'validation',batch.validation,
      'people',(select jsonb_agg(to_jsonb(p) order by p.nome) from roster p),
      'counts',case when exists(select 1 from days) then (
        select jsonb_build_object('deficits',count(*) filter(where kind='deficit'),
          'atestados_dias',count(distinct (x->>'empresa_codigo',x->>'matricula',x->>'data')) filter(where kind='atestado_dia'),
          'faltas_pendentes',count(*) filter(where kind='falta_pendente'))
        from occurrences
      ) else null end,
      'coverage',(select jsonb_build_object('days',count(*),'people',count(distinct (x->>'empresa_codigo',x->>'matricula'))) from days),
      'days',case when p_employee is not null then (
        select jsonb_agg(jsonb_build_object('date',x->>'data','status',x->>'situacao_dia','planned',x->>'minutos_previstos',
          'worked',x->>'minutos_trabalhados','review',case when x->>'data'='2026-12-04' then 'Pendente' else 'Provisório' end) order by x->>'data')
        from days
      ) end,
      'occurrences',case when p_employee is not null then (
        select jsonb_agg(jsonb_build_object('date',x->>'data','kind',kind,'minutes',x->>'minutos') order by x->>'data',kind)
        from occurrences
      ) end
    )
  );
end;
$$;
revoke all on function public.quality_pontotel_import(uuid,jsonb,boolean), public.quality_pontotel_detail(uuid,text,text,text,date,date) from public,anon;
grant execute on function public.quality_pontotel_import(uuid,jsonb,boolean), public.quality_pontotel_detail(uuid,text,text,text,date,date) to authenticated;
