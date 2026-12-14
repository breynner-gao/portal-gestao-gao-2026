create table private.chemical_bath_checklists (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations,
 unit_id uuid not null references public.units,
 machine text not null,
 check_date date not null,
 actor_id uuid not null,
 responsible text not null,
 created_at timestamptz not null default now(),
 results jsonb not null
);
alter table private.chemical_bath_checklists enable row level security;
revoke all on private.chemical_bath_checklists from public,anon,authenticated;
create index chemical_bath_checklists_machine on private.chemical_bath_checklists(organization_id,unit_id,machine,check_date desc);

create function public.chemical_bath_checklist_list(p_org uuid,p_unit uuid,p_machine text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.recipe_r2_can_read(p_org,p_unit) then
   raise exception 'Sem acesso ao checklist desta unidade.' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(w) order by w.check_date desc,w.created_at desc),'[]'::jsonb) from (
    select c.check_date,to_char(c.check_date,'IYYY-"S"IW') iso_week,c.responsible,c.results,c.created_at
    from private.chemical_bath_checklists c where c.organization_id=p_org and c.unit_id=p_unit and c.machine=p_machine
    order by c.check_date desc,c.created_at desc limit 30
 ) w);
end;
$$;

create function public.chemical_bath_checklist_register(p_org uuid,p_unit uuid,p_machine text,p_date date,p_results jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 k text;
 saved uuid;
 person text;
begin
 if actor is null or not private.recipe_r2_can_write(p_org,p_unit,actor)
    or not exists(select 1 from public.units where id=p_unit and name='GAO LAVANDERIA') then
   raise exception 'Sem permissão para registrar checklist nesta unidade.' using errcode='42501';
 end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date or
   not exists(select 1 from private.chemical_recipe_r2_catalog where data->>'machine'=p_machine) then
   raise exception 'Data ou máquina inválida.';
 end if;
 if jsonb_typeof(p_results) is distinct from 'object' or octet_length(p_results::text)>5000 then
   raise exception 'Verificações inválidas.';
 end if;
 if (select count(*) from jsonb_object_keys(p_results))<>4 then raise exception 'Informe quatro verificações.'; end if;
 foreach k in array array['steam','water','sanitizer','drain'] loop
   if coalesce(p_results->k->>'result','') not in ('Conforme','Desvio')
      or length(coalesce(p_results->k->>'note',''))>400
      or (p_results->k->>'result'='Desvio' and coalesce(btrim(p_results->k->>'note'),'')='') then
     raise exception 'Informe todos os resultados e descreva os desvios.';
   end if;
 end loop;
 select coalesce(nullif(btrim(full_name),''),username) into person from public.profiles where id=actor;
 insert into private.chemical_bath_checklists(organization_id,unit_id,machine,check_date,actor_id,responsible,results)
 values(p_org,p_unit,p_machine,p_date,actor,coalesce(person,actor::text),p_results) returning id into saved;
 return saved;
end;
$$;
revoke all on function public.chemical_bath_checklist_list(uuid,uuid,text),public.chemical_bath_checklist_register(uuid,uuid,text,date,jsonb) from public,anon;
grant execute on function public.chemical_bath_checklist_list(uuid,uuid,text),public.chemical_bath_checklist_register(uuid,uuid,text,date,jsonb) to authenticated;
