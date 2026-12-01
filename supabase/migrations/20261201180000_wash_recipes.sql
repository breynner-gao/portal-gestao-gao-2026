insert into public.permission_catalog(code,module,resource,action,label) values
 ('quality.wash.view','quality','wash','view','Consultar receitas vigentes de lavagem'),
 ('quality.wash.audit','quality','wash','audit','Auditar receitas de lavagem e registrar evidências'),
 ('quality.wash.finance','quality','wash','finance','Consultar custos das receitas de lavagem'),
 ('quality.wash.manage','quality','wash','manage','Aprovar e versionar receitas e custos de lavagem')
on conflict do nothing;

insert into public.access_role_permissions(role_id,permission_code)
select r.id,c.code from public.access_roles r
join public.organizations o on o.id=r.organization_id and o.kind='gao'
cross join public.permission_catalog c
where c.code like 'quality.wash.%' and (
 r.name='Administrador Geral'
 or (lower(r.name) in ('gerência de qualidade','gerente de qualidade','gerência da qualidade','gerente da qualidade') and c.code like 'quality.wash.%')
 or (lower(r.name) in ('supervisão de qualidade','supervisora de qualidade','supervisor de qualidade','supervisão da qualidade','qualidade') and c.action in ('view','audit'))
 or (lower(r.name) in ('diretoria','diretor','diretora') and c.action in ('view','finance'))
 or (lower(r.name) in ('produção','operador de produção') and c.action='view')
) on conflict do nothing;

insert into public.member_permissions(membership_id,permission_code,allowed)
select m.id,p.permission_code,true from public.memberships m
join public.access_role_permissions p on p.role_id=m.access_role_id
where p.permission_code like 'quality.wash.%'
on conflict do nothing;

create table private.wash_recipes_versions (
 unit_id uuid not null references public.units,
 kind text not null check(kind in ('recipe','price','rates','audit','production')),
 item text not null check(length(item) between 1 and 120),
 version integer not null check(version > 0),
 payload jsonb not null check(jsonb_typeof(payload)='object' and pg_column_size(payload)<100000),
 justification text not null check(length(trim(justification)) between 1 and 2000),
 changed_at timestamptz not null default clock_timestamp(),
 changed_by uuid references public.profiles,
 primary key(unit_id,kind,item,version)
);
alter table private.wash_recipes_versions enable row level security;
revoke all on private.wash_recipes_versions from public,anon,authenticated;

create table private.wash_recipe_evidence (
 id uuid primary key default gen_random_uuid(),
 unit_id uuid not null references public.units,
 program text not null check(program ~ '^[0-9]{2}$'),
 chamber integer check(chamber between 1 and 11),
 filename text not null check(length(filename) between 1 and 200),
 image_data text not null check(length(image_data)<2800000 and image_data ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'),
 created_at timestamptz not null default clock_timestamp(),
 actor uuid references public.profiles
);
alter table private.wash_recipe_evidence enable row level security;
revoke all on private.wash_recipe_evidence from public,anon,authenticated;

create function private.wash_rights(p_unit uuid) returns text[]
language sql stable security definer set search_path='' as $$
 select array(
 select distinct c.code from public.units u
 join public.organizations o on o.id=u.organization_id and o.kind='gao' and o.active
 join public.memberships m on m.organization_id=o.id and m.profile_id=auth.uid() and m.active
 join public.profiles p on p.id=m.profile_id and p.active
 cross join public.permission_catalog c
 where u.id=p_unit and c.code like 'quality.wash.%'
 and (m.all_units or m.unit_id=u.id or exists(select 1 from public.membership_units mu where mu.membership_id=m.id and mu.unit_id=u.id))
 and (m.role_name='Administrador Geral' or exists(select 1 from public.member_permissions mp where mp.membership_id=m.id and mp.permission_code=c.code and mp.allowed))
 );
$$;
revoke all on function private.wash_rights(uuid) from public,anon,authenticated;

create function public.wash_units() returns table(id uuid,name text,rights text[])
language sql stable security definer set search_path='' as $$
 select u.id,u.name,p.rights from public.units u cross join lateral (select private.wash_rights(u.id) rights) p
 where cardinality(p.rights)>0 order by u.name,u.id;
$$;

create function public.wash_read(p_unit uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare rights text[]:=private.wash_rights(p_unit);
 can_audit boolean:=rights && array['quality.wash.audit','quality.wash.manage'];
 can_finance boolean:=rights && array['quality.wash.finance','quality.wash.manage'];
begin
 if cardinality(rights)=0 then raise exception 'Acesso a receitas de lavagem não permitido' using errcode='42501';end if;
 return jsonb_build_object(
 'items',(select coalesce(jsonb_agg(
 jsonb_build_object('kind',v.kind,'item',v.item,'version',v.version,'payload',
 case when not can_finance then v.payload - array['costActual','costForecast','costChemical','costWater','financeSnapshot','financialImpact'] else v.payload end,
 'justification',case when can_audit or can_finance then v.justification else null end,'changedAt',v.changed_at,
 'changedBy',case when can_audit or can_finance then v.changed_by else null end,
 'actorName',case when can_audit or can_finance then p.full_name else null end)
 order by v.kind,v.item,v.version),'[]') from private.wash_recipes_versions v left join public.profiles p on p.id=v.changed_by where v.unit_id=p_unit
 and (v.kind='recipe' or v.kind in ('price','rates') and can_finance or v.kind='audit' and (can_audit or v.item='margem') or v.kind='production' and (can_finance or can_audit))
 and (can_audit or can_finance or not exists(select 1 from private.wash_recipes_versions n where n.unit_id=v.unit_id and n.kind=v.kind and n.item=v.item and n.version>v.version))),
 'evidence',(select coalesce(jsonb_agg(to_jsonb(e)-'image_data'-'unit_id' order by e.created_at desc),'[]')
 from private.wash_recipe_evidence e where e.unit_id=p_unit and can_audit));
end;
$$;

create function public.wash_save(p_unit uuid,p_kind text,p_item text,p_version integer,p_payload jsonb,p_reason text) returns integer
language plpgsql security definer set search_path='' as $$
declare rights text[]:=private.wash_rights(p_unit); current_version integer;
begin
 if not ('quality.wash.manage'=any(rights) or p_kind='audit' and 'quality.wash.audit'=any(rights)) then
  raise exception 'Ação não autorizada para este papel' using errcode='42501';
 end if;
 if p_kind='audit' and p_item='margem' and not 'quality.wash.manage'=any(rights) then
  raise exception 'A margem precisa de aprovação da Gerência de Qualidade' using errcode='42501';
 end if;
 if p_kind='recipe' and (p_item !~ '^[0-9]{2}$' or coalesce(p_payload->>'name','')='' or p_payload->>'program' is distinct from p_item
 or coalesce((p_payload->>'effectiveDate')::date,date '9999-12-31')>(now() at time zone 'America/Sao_Paulo')::date
 or jsonb_typeof(p_payload->'channels') is distinct from 'array' or jsonb_typeof(p_payload->'chambers') is distinct from 'array') then
  raise exception 'Programa, nome, câmaras e canais são obrigatórios';
 end if;
 if p_kind='price' and (coalesce(p_payload->>'code','')='' or (p_payload->>'validFrom')::date is null
 or coalesce((p_payload->>'pack')::numeric,0)<=0 or coalesce((p_payload->>'amount')::numeric,-1)<0
 or coalesce(p_payload->>'unit','') not in ('kg','L')) then raise exception 'Informe o código e a vigência do preço'; end if;
 if p_kind='production' and ((p_payload->>'date')::date is null or not exists(
 select 1 from private.wash_recipes_versions v where v.unit_id=p_unit and v.kind='recipe' and v.item=p_payload->>'program' and v.version=(p_payload->>'recipeVersion')::integer)) then
 raise exception 'Informe data e versão existente da receita';
 end if;
 if p_kind='audit' and nullif(p_payload->>'evidenceId','') is not null and not exists(
 select 1 from private.wash_recipe_evidence e where e.unit_id=p_unit and e.program=p_payload->>'program' and e.id=(p_payload->>'evidenceId')::uuid
 ) then raise exception 'Evidência não pertence à receita'; end if;
 if p_kind='audit' and not exists(select 1 from private.wash_recipes_versions v where v.unit_id=p_unit and v.kind='recipe' and v.item=p_payload->>'program') then
 raise exception 'Receita inexistente';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_unit::text||'/'||p_kind||'/'||p_item,31));
 select coalesce(max(version),0) into current_version from private.wash_recipes_versions
 where unit_id=p_unit and kind=p_kind and item=p_item;
 if p_version is distinct from current_version then raise exception 'Registro atualizado por outra sessão. Atualize os dados antes de salvar.' using errcode='40001'; end if;
 insert into private.wash_recipes_versions(unit_id,kind,item,version,payload,justification,changed_by)
 values(p_unit,p_kind,p_item,current_version+1,p_payload,p_reason,auth.uid());
 return current_version+1;
end;
$$;

create function public.wash_add_evidence(p_unit uuid,p_program text,p_chamber integer,p_filename text,p_data text) returns uuid
language plpgsql security definer set search_path='' as $$
declare inserted uuid;
begin
 if not(private.wash_rights(p_unit) && array['quality.wash.audit','quality.wash.manage']) then raise exception 'Sem permissão para anexar evidência' using errcode='42501';end if;
 if not exists(select 1 from private.wash_recipes_versions v where v.unit_id=p_unit and v.kind='recipe' and v.item=p_program) then raise exception 'Receita inexistente';end if;
 insert into private.wash_recipe_evidence(unit_id,program,chamber,filename,image_data,actor)
 values(p_unit,p_program,p_chamber,p_filename,p_data,auth.uid()) returning id into inserted;
 return inserted;
end;
$$;

create function public.wash_get_evidence(p_unit uuid,p_id uuid) returns text
language plpgsql stable security definer set search_path='' as $$
begin
 if not(private.wash_rights(p_unit) && array['quality.wash.audit','quality.wash.manage']) then raise exception 'Sem permissão para consultar evidência' using errcode='42501';end if;
 return (select image_data from private.wash_recipe_evidence where unit_id=p_unit and id=p_id);
end;
$$;

revoke all on function public.wash_units(),public.wash_read(uuid),public.wash_save(uuid,text,text,integer,jsonb,text),public.wash_add_evidence(uuid,text,integer,text,text),public.wash_get_evidence(uuid,uuid) from public,anon;
grant execute on function public.wash_units(),public.wash_read(uuid),public.wash_save(uuid,text,text,integer,jsonb,text),public.wash_add_evidence(uuid,text,integer,text,text),public.wash_get_evidence(uuid,uuid) to authenticated;
