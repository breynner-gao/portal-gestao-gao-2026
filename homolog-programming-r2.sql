-- HOMOLOGATION ONLY: aotvwmuddqkqrvadngsn. Preserve existing routes and schedules.
begin;
do $$begin
 if current_database() <> 'postgres' then raise exception 'Unexpected database'; end if;
end$$;

alter table public.laundry_delivery_schedules add column effective_from date not null default '-infinity';
alter table public.laundry_collection_schedules_v2 add column effective_from date not null default '-infinity';
alter table public.laundry_delivery_schedules alter column effective_from set default (((now() at time zone 'America/Sao_Paulo')::date)+1);
alter table public.laundry_collection_schedules_v2 alter column effective_from set default (((now() at time zone 'America/Sao_Paulo')::date)+1);

create function private.programming_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare duplicate_exists boolean; actual_client uuid; start_time time; start_expression text;
begin
 if tg_op='DELETE' then raise exception 'Programações não podem ser excluídas. Use Desativar sem apagar.' using errcode='42501'; end if;
 if auth.uid() is not null and not private.homolog_window_editor(false) then raise exception 'Somente Administrador e Logística/Rouparia podem alterar programações.' using errcode='42501'; end if;
 select u.client_id into actual_client from public.laundry_sectors s join public.laundry_units u on u.id=s.unit_id where s.id=new.sector_id;
 if tg_table_name='laundry_collection_schedules_v2' and (to_jsonb(new)->>'client_id')::uuid is distinct from actual_client then raise exception 'O setor não pertence ao cliente escolhido.' using errcode='22023'; end if;
 if tg_op='INSERT' then new.effective_from:=((now() at time zone 'America/Sao_Paulo')::date)+1;
 else new.effective_from:=old.effective_from; end if;
 start_expression:=case when tg_table_name='laundry_collection_schedules_v2' then 'coalesce(scheduled_start,scheduled_time)' else 'scheduled_time' end;
 start_time:=coalesce((to_jsonb(new)->>'scheduled_start')::time,new.scheduled_time);
 if tg_op='INSERT' or (new.sector_id,new.weekday,start_time) is distinct from (old.sector_id,old.weekday,coalesce((to_jsonb(old)->>'scheduled_start')::time,old.scheduled_time)) then
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name||'/'||new.sector_id::text||'/'||new.weekday||'/'||start_time::text,0));
  execute format('select exists(select 1 from public.%I where sector_id=$1 and weekday=$2 and %s=$3 and id<>$4)',tg_table_name,start_expression)
   into duplicate_exists using new.sector_id,new.weekday,start_time,new.id;
  if duplicate_exists then raise exception 'Já existe programação para este setor, tipo, dia e início. Edite ou reative a existente.' using errcode='23505'; end if;
 end if;
 return new;
end$$;
revoke all on function private.programming_guard() from public,anon,authenticated;
create trigger programming_guard before insert or update or delete on public.laundry_delivery_schedules for each row execute function private.programming_guard();
create trigger programming_guard before insert or update or delete on public.laundry_collection_schedules_v2 for each row execute function private.programming_guard();

-- Also protect direct/API generation, not just the automatic generators.
create function private.programming_route_eligibility() returns trigger language plpgsql security definer set search_path='' as $$
declare valid_from date;
begin
 if tg_table_name='laundry_deliveries' then select effective_from into valid_from from public.laundry_delivery_schedules where id=new.schedule_id;
 else select effective_from into valid_from from public.laundry_collection_schedules_v2 where id=new.schedule_id; end if;
 if new.service_date<valid_from then raise exception 'Nova programação só entra na rotina a partir do dia seguinte.' using errcode='22023'; end if;
 return new;
end$$;
revoke all on function private.programming_route_eligibility() from public,anon,authenticated;
create trigger programming_route_eligibility before insert on public.laundry_deliveries for each row execute function private.programming_route_eligibility();
create trigger programming_route_eligibility before insert on public.laundry_collection_runs_v2 for each row execute function private.programming_route_eligibility();

create function private.programming_item_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not private.homolog_window_editor(false) then raise exception 'Somente Administrador e Logística/Rouparia podem alterar itens de programação.' using errcode='42501'; end if;
 return case when tg_op='DELETE' then old else new end;
end$$;
revoke all on function private.programming_item_guard() from public,anon,authenticated;
create trigger programming_item_guard before insert or update or delete on public.laundry_delivery_schedule_items for each row execute function private.programming_item_guard();
create trigger programming_item_audit after insert or update or delete on public.laundry_delivery_schedule_items for each row execute function private.homolog_audit_schedule_change();

create function public.homolog_programming_catalog() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not private.homolog_window_editor(false) then raise exception 'Acesso restrito à administração e Logística/Rouparia.' using errcode='42501'; end if;
 return jsonb_build_object('canEdit',true,
 'clients',(select coalesce(jsonb_agg(to_jsonb(c) order by c.name),'[]') from (select id,code,name,active from public.laundry_clients where public.gao_can_access_laundry_client(id))c),
 'sectors',(select coalesce(jsonb_agg(to_jsonb(s) order by s.name),'[]') from (select s.id,s.name,s.active,u.client_id,u.name unit_name from public.laundry_sectors s join public.laundry_units u on u.id=s.unit_id where public.gao_can_access_laundry_client(u.client_id))s),
 'products',(select coalesce(jsonb_agg(to_jsonb(p) order by p.name),'[]') from (select id,code,name,active from public.laundry_products)p),
 'items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]') from public.laundry_delivery_schedule_items i join public.laundry_delivery_schedules ds on ds.id=i.schedule_id join public.laundry_sectors s on s.id=ds.sector_id join public.laundry_units u on u.id=s.unit_id where public.gao_can_access_laundry_client(u.client_id)),
 'rows',(select coalesce(jsonb_agg(to_jsonb(r) order by client,sector,weekday,start_time),'[]') from (
 select ds.id,'entrega'::text kind,u.client_id,ds.sector_id,c.name client,s.name sector,ds.weekday,ds.shift,ds.scheduled_time start_time,ds.window_end end_time,ds.active,ds.timing_pending,ds.timing_pending_reason,ds.updated_at,ds.effective_from from public.laundry_delivery_schedules ds join public.laundry_sectors s on s.id=ds.sector_id join public.laundry_units u on u.id=s.unit_id join public.laundry_clients c on c.id=u.client_id where public.gao_can_access_laundry_client(c.id)
 union all
 select ds.id,'coleta',u.client_id,ds.sector_id,c.name,s.name,ds.weekday,ds.shift,coalesce(ds.scheduled_start,ds.scheduled_time),ds.scheduled_end,ds.active,ds.timing_pending,ds.timing_pending_reason,ds.updated_at,ds.effective_from from public.laundry_collection_schedules_v2 ds join public.laundry_sectors s on s.id=ds.sector_id join public.laundry_units u on u.id=s.unit_id join public.laundry_clients c on c.id=u.client_id where public.gao_can_access_laundry_client(c.id)
 )r));
end$$;
revoke all on function public.homolog_programming_catalog() from public,anon;
grant execute on function public.homolog_programming_catalog() to authenticated;

create function public.homolog_save_programming(p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid:=(p_data->>'id')::uuid; kind text:=p_data->>'kind'; sector uuid:=(p_data->>'sector_id')::uuid;
 client uuid:=(p_data->>'client_id')::uuid; a time:=(p_data->>'start')::time; b time:=(p_data->>'end')::time;
 shift_name text:=p_data->>'shift'; enabled boolean:=coalesce((p_data->>'active')::boolean,true);
 days integer[]; day integer; keep_day integer; saved uuid; ids uuid[]:='{}'; prev record; product record; t text; actual_client uuid;
begin
 if auth.uid() is null or not private.homolog_window_editor(false) then raise exception 'Somente Administrador e Logística/Rouparia podem salvar programações.' using errcode='42501'; end if;
 select null::uuid id,null::integer weekday,null::timestamptz updated_at,null::uuid sector_id into prev;
 if kind not in ('entrega','coleta') or kind is null then raise exception 'Tipo inválido.' using errcode='22023'; end if;
 select u.client_id into actual_client from public.laundry_sectors s join public.laundry_units u on u.id=s.unit_id join public.laundry_clients c on c.id=u.client_id where s.id=sector;
 if actual_client is null or client is distinct from actual_client or not public.gao_can_access_laundry_client(client) then raise exception 'Cliente ou setor sem acesso.' using errcode='42501'; end if;
 select array_agg(distinct value::integer order by value::integer) into days from jsonb_array_elements_text(p_data->'weekdays');
 if cardinality(days) is null or cardinality(days)=0 or exists(select 1 from unnest(days)d where d not between 0 and 6) then raise exception 'Selecione dias válidos (domingo = 0).'; end if;
 if a is null or b is null or b<=a or not ((shift_name='MANHA' and a>=time '03:00' and b<=time '12:00')or(shift_name='TARDE' and a>=time '12:01' and b<=time '17:00')or(shift_name='NOITE' and a>=time '17:01' and b<=time '22:00')) then raise exception 'Informe fim maior que início, dentro do turno.' using errcode='22023'; end if;
 if kind='entrega' then
  if jsonb_typeof(p_data->'items') is distinct from 'array' or jsonb_array_length(p_data->'items')=0 then raise exception 'Informe itens e quantidades previstas.'; end if;
  if exists(select 1 from jsonb_to_recordset(p_data->'items') as i(product_id uuid,quantity numeric) left join public.laundry_products p on p.id=i.product_id where p.id is null or i.quantity is null or i.quantity<=0 or i.quantity<>trunc(i.quantity)) then raise exception 'Informe produtos válidos e quantidades inteiras positivas.'; end if;
  if exists(select 1 from jsonb_to_recordset(p_data->'items') as i(product_id uuid) group by product_id having count(*)>1) then raise exception 'Produto repetido: informe uma quantidade total por produto.'; end if;
 end if;
 t:=case when kind='entrega' then 'laundry_delivery_schedules' else 'laundry_collection_schedules_v2' end;
 if rid is not null then
  execute format('select * from public.%I where id=$1 for update',t) into prev using rid;
  if prev.id is null then raise exception 'Programação não encontrada.'; end if;
  if prev.sector_id<>sector then raise exception 'O setor de uma programação existente não pode ser trocado.'; end if;
  if p_data->>'expected_updated_at' is null or prev.updated_at is distinct from (p_data->>'expected_updated_at')::timestamptz then raise exception 'Programação alterada por outra pessoa. Atualize a lista.' using errcode='40001'; end if;
 end if;
 keep_day:=case when rid is not null and prev.weekday=any(days) then prev.weekday else days[1] end;
 foreach day in array days loop
  saved:=null;
  if rid is not null and day=keep_day then
   if kind='entrega' then update public.laundry_delivery_schedules set weekday=day,shift=shift_name,scheduled_time=a,window_end=b,active=enabled where id=rid returning id into saved;
   else update public.laundry_collection_schedules_v2 set weekday=day,shift=shift_name,scheduled_time=a,scheduled_start=a,scheduled_end=b,active=enabled where id=rid returning id into saved; end if;
  else
   if kind='entrega' then insert into public.laundry_delivery_schedules(sector_id,weekday,shift,scheduled_time,window_end,active) values(sector,day,shift_name,a,b,enabled) returning id into saved;
   else insert into public.laundry_collection_schedules_v2(client_id,sector_id,weekday,shift,scheduled_time,scheduled_start,scheduled_end,active) values(client,sector,day,shift_name,a,a,b,enabled) returning id into saved; end if;
  end if;
  if kind='entrega' then
   delete from public.laundry_delivery_schedule_items where schedule_id=saved and product_id not in (select (i->>'product_id')::uuid from jsonb_array_elements(p_data->'items')i);
   for product in select * from jsonb_to_recordset(p_data->'items') as i(product_id uuid,quantity integer) loop
    insert into public.laundry_delivery_schedule_items(schedule_id,product_id,quantity) values(saved,product.product_id,product.quantity) on conflict(schedule_id,product_id) do update set quantity=excluded.quantity;
   end loop;
  end if;
  ids:=array_append(ids,saved);
 end loop;
 return jsonb_build_object('ids',ids,'count',cardinality(ids),'effective_from',((now() at time zone 'America/Sao_Paulo')::date)+1);
end$$;
revoke all on function public.homolog_save_programming(jsonb) from public,anon;
grant execute on function public.homolog_save_programming(jsonb) to authenticated;

-- Retain every other Fase 1 generator rule; only add the eligibility date.
do $$declare p regprocedure; code text; begin
 for p in select oid::regprocedure from pg_proc where pronamespace='private'::regnamespace and proname in ('generate_laundry_delivery_routes_at','generate_laundry_collection_routes_at') loop
  code:=pg_get_functiondef(p);
  if code like '%WHERE ds.active AND sec.active%' then code:=replace(code,'WHERE ds.active AND sec.active','WHERE ds.effective_from<=p_service_date AND ds.active AND sec.active');
  elsif code like '%WHERE s.active AND x.active%' then code:=replace(code,'WHERE s.active AND x.active','WHERE s.effective_from<=p_day AND s.active AND x.active');
  else raise exception 'Generator changed: %; review instead of overwriting',p; end if;
  execute code;
 end loop;
end$$;
create function public.homolog_deactivate_programming(p_id uuid,p_kind text,p_expected_updated_at timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
declare t text; before_row jsonb; after_row jsonb; client uuid;
begin
 if auth.uid() is null or not private.homolog_window_editor(false) then raise exception 'Sem permissão para desativar programações.' using errcode='42501'; end if;
 if p_kind not in ('entrega','coleta') or p_kind is null then raise exception 'Tipo inválido'; end if;
 t:=case when p_kind='entrega' then 'laundry_delivery_schedules' else 'laundry_collection_schedules_v2' end;
 execute format('select to_jsonb(s) from public.%I s where id=$1 for update',t) into before_row using p_id;
 if before_row is null then raise exception 'Programação não encontrada'; end if;
 select u.client_id into client from public.laundry_sectors s join public.laundry_units u on u.id=s.unit_id where s.id=(before_row->>'sector_id')::uuid;
 if not public.gao_can_access_laundry_client(client) then raise exception 'Cliente sem acesso' using errcode='42501'; end if;
 if p_expected_updated_at is null or (before_row->>'updated_at')::timestamptz is distinct from p_expected_updated_at then raise exception 'Programação alterada por outra pessoa. Atualize a lista.' using errcode='40001'; end if;
 execute format('update public.%I set active=false where id=$1 returning to_jsonb(%I)',t,t) into after_row using p_id;
 return after_row;
end$$;
revoke all on function public.homolog_deactivate_programming(uuid,text,timestamptz) from public,anon;
grant execute on function public.homolog_deactivate_programming(uuid,text,timestamptz) to authenticated;
commit;
