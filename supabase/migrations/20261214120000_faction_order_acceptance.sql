create table private.fabric_faction_dispatches (
  order_id uuid primary key,
  organization_id uuid not null,
  profile_id uuid not null references public.profiles(id),
  due_on date not null,
  status text not null default 'AGUARDANDO' check (status in ('AGUARDANDO','ACEITO','AJUSTE','CANCELADO')),
  revision integer not null default 1,
  foreign key (order_id, organization_id) references public.fabric_production_orders(id, organization_id)
);

create table private.fabric_faction_dispatch_events (
  order_id uuid not null references private.fabric_faction_dispatches(order_id),
  action_id uuid primary key,
  actor_id uuid not null,
  happened_at timestamptz not null default clock_timestamp(),
  status text not null,
  revision integer not null,
  note text,
  offer jsonb
);
create index fabric_dispatch_event_order_idx on private.fabric_faction_dispatch_events(order_id,happened_at);
create index fabric_dispatch_profile_idx on private.fabric_faction_dispatches(profile_id);
create index fabric_dispatch_org_idx on private.fabric_faction_dispatches(organization_id);
revoke all on private.fabric_faction_dispatches,private.fabric_faction_dispatch_events from public,anon,authenticated;

create function public.fabric_faction_dispatch_send(p_org uuid,p_as_of date,p_due date,p_email text,p_key uuid,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  target uuid;
  work_order uuid;
  line jsonb;
  recipe public.fabric_product_recipes;
  ref text;
  qty integer;
  covered integer;
  inputs jsonb := '[]'::jsonb;
  result jsonb;
begin
  if actor is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.production.manage'),false) then
    raise exception 'Sem permissão para enviar pedidos à facção.' using errcode='42501';
  end if;
  if p_key is null or p_as_of is null or p_due is null or
     p_due < (now() at time zone 'America/Sao_Paulo')::date or
     length(coalesce(p_email,'')) > 254 or jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Confira a posição, a facção e o prazo.';
  end if;
  if jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'Selecione de 1 a 100 referências.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('faction-dispatch:'||p_org||':'||p_key,0));
  select e.order_id into work_order
    from private.fabric_faction_dispatch_events e
    join private.fabric_faction_dispatches d on d.order_id=e.order_id
    where e.action_id=p_key and e.actor_id=actor and e.revision=1 and e.status='AGUARDANDO'
      and d.organization_id=p_org;
  if found then return jsonb_build_object('order_id',work_order,'created',false); end if;

  select p.id into target from auth.users u join public.profiles p on p.id=u.id
    where lower(u.email)=lower(trim(p_email)) and p.active;
  if target is null or target=actor then raise exception 'Informe outra conta ativa do Portal da Facção.'; end if;

  for line in select value from jsonb_array_elements(p_lines) order by value->>'reference' loop
    ref := trim(line->>'reference');
    qty := (line->>'quantity')::integer;
    if ref is null or length(ref) not between 1 and 120 or qty is null or qty not between 1 and 100000 or
       exists(select 1 from jsonb_array_elements(inputs) x where x->>'source_item_key'=ref)
    then raise exception 'Referência repetida ou quantidade inválida.'; end if;

    -- Same key and order as the existing make-to-order RPC.
    perform pg_advisory_xact_lock(hashtextextended(p_org::text||':'||ref,0));
    select * into recipe from public.fabric_product_recipes
      where id=(line->>'recipe_id')::uuid and organization_id=p_org and active and product_reference=ref;
    if not found then raise exception 'Ficha técnica indisponível para a referência %.',ref; end if;

    select coalesce(sum(i.ordered_pieces),0)::integer into covered
      from public.fabric_production_order_items i join public.fabric_production_orders o
        on o.id=i.order_id and o.organization_id=i.organization_id
      where i.organization_id=p_org and i.source_item_key=ref and o.status in ('ABERTA','PARCIAL','ENVIADA');
    if covered is distinct from (line->>'expected_open')::integer then
      raise exception 'As ordens da referência % mudaram. Atualize o Mapa antes de enviar.',ref;
    end if;

    inputs := inputs || jsonb_build_array(jsonb_build_object(
      'source_item_key',ref,'product_reference',ref,'product_name',recipe.product_name,
      'requested_pieces',qty+covered,'recipe_id',recipe.id,
      'planned_price_per_m',greatest(0,least(99999,coalesce((line->>'planned_price_per_m')::numeric,0)))
    ));
  end loop;

  result := public.fabric_create_orders_for_demand(p_org,p_as_of,inputs,'faction-dispatch-'||p_key);
  work_order := (result->>'order_id')::uuid;
  if work_order is null or (result->>'item_count')::integer <> jsonb_array_length(inputs) then
    raise exception 'O saldo mudou. Atualize o Mapa antes de salvar.';
  end if;
  insert into private.fabric_faction_dispatches(order_id,organization_id,profile_id,due_on)
    values(work_order,p_org,target,p_due);
  insert into public.fabric_faction_assignments(order_item_id,organization_id,profile_id,assigned_by)
    select id,p_org,target,actor from public.fabric_production_order_items
    where order_id=work_order and organization_id=p_org;
  insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,offer)
    values(work_order,p_key,actor,'AGUARDANDO',1,jsonb_build_object('due_on',p_due,'lines',p_lines));
  return result;
end;
$$;

create function public.fabric_faction_dispatch_list(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or (p_org is not null and not (
    coalesce(public.fabric_user_has_permission(p_org,'textiles.production.manage'),false) or
    coalesce(public.fabric_user_has_permission(p_org,'textiles.inventory.view'),false)
  )) then raise exception 'Acesso não permitido.' using errcode='42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',d.order_id,'number',o.order_number,'due_on',d.due_on,'status',d.status,
      'order_status',o.status,'revision',d.revision,'name',p.full_name,
      'lines',(select jsonb_agg(jsonb_build_object(
        'id',i.id,'reference',i.product_reference,'name',i.product_name,'quantity',i.ordered_pieces,
        'delivered',(select coalesce(sum(r.accepted_pieces),0) from public.fabric_faction_returns r
          where r.order_item_id=i.id and r.organization_id=d.organization_id)
      ) order by i.product_reference) from public.fabric_production_order_items i
        where i.order_id=o.id and i.organization_id=d.organization_id),
      'events',(select jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'at',e.happened_at,
        'revision',e.revision,'author',author.full_name,
        'due_on',e.offer->>'due_on')
        order by e.happened_at) from private.fabric_faction_dispatch_events e
        join public.profiles author on author.id=e.actor_id where e.order_id=d.order_id)
    ) order by o.created_at desc),'[]'::jsonb)
    from private.fabric_faction_dispatches d
    join public.fabric_production_orders o on o.id=d.order_id and o.organization_id=d.organization_id
    join public.organizations org on org.id=d.organization_id and org.active
    join public.profiles p on p.id=d.profile_id
    where (p_org is null and d.profile_id=auth.uid() and p.active) or d.organization_id=p_org
  );
end;
$$;

create function public.fabric_faction_dispatch_response(p_order uuid,p_revision integer,p_key uuid,p_action text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare
  d private.fabric_faction_dispatches;
  actor uuid := auth.uid();
begin
  select dispatch.* into d from private.fabric_faction_dispatches dispatch
    join public.profiles p on p.id=dispatch.profile_id and p.active
    join public.organizations org on org.id=dispatch.organization_id and org.active
    where dispatch.order_id=p_order and dispatch.profile_id=actor for update of dispatch;
  if not found then raise exception 'Pedido indisponível para esta conta.' using errcode='42501'; end if;
  if exists(select 1 from private.fabric_faction_dispatch_events e where
      e.order_id=p_order and e.action_id=p_key and e.actor_id=actor and e.revision=p_revision and e.status=p_action)
  then return; end if;
  if p_key is null or p_action is null or p_action not in ('ACEITO','AJUSTE') or
    length(coalesce(trim(p_note),''))>1000 or (p_action='AJUSTE' and nullif(trim(p_note),'') is null)
  then raise exception 'Informe o motivo do ajuste ou confirme o aceite.'; end if;
  if d.revision is distinct from p_revision or d.status<>'AGUARDANDO' or not exists (
    select 1 from public.fabric_production_orders o where o.id=p_order and o.status='ABERTA'
  ) then raise exception 'O pedido mudou. Atualize a lista antes de responder.'; end if;

  if p_action='ACEITO' and exists (
    select 1 from public.fabric_production_order_items i
    where i.order_id=p_order and not exists (
      select 1 from private.fabric_faction_dispatch_events event
      cross join lateral jsonb_array_elements(event.offer->'lines') offered
      where event.order_id=p_order and event.revision=p_revision and event.status='AGUARDANDO'
        and coalesce(offered->>'id',offered->>'reference') in (i.id::text,i.product_reference)
        and (offered->>'quantity')::integer=i.ordered_pieces
    )
  ) then raise exception 'As quantidades mudaram. Solicite o reenvio do pedido para aceite.'; end if;

  update private.fabric_faction_dispatches set status=p_action where order_id=p_order;
  insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,note)
    values(p_order,p_key,actor,p_action,p_revision,nullif(trim(p_note),''));
end;
$$;

create function public.fabric_faction_dispatch_revision(p_org uuid,p_order uuid,p_revision integer,p_key uuid,p_due date,p_lines jsonb,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare
  d private.fabric_faction_dispatches;
  line jsonb;
  item public.fabric_production_order_items;
  quantity integer;
  actor uuid := auth.uid();
begin
  if actor is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.production.manage'),false) then
    raise exception 'Sem permissão para revisar o pedido.' using errcode='42501';
  end if;
  select * into d from private.fabric_faction_dispatches where order_id=p_order and organization_id=p_org for update;
  if not found then raise exception 'Pedido indisponível.'; end if;
  if exists(select 1 from private.fabric_faction_dispatch_events where
    order_id=p_order and action_id=p_key and actor_id=actor and revision=p_revision+1)
  then return; end if;
  if d.status<>'AJUSTE' or d.revision is distinct from p_revision or p_key is null
     or length(coalesce(trim(p_note),''))>1000 or nullif(trim(p_note),'') is null
     or not exists (select 1 from public.fabric_production_orders o where o.id=p_order and o.status='ABERTA')
  then raise exception 'Atualize o pedido e informe o que foi decidido.'; end if;

  if p_due is null then
    if exists(select 1 from public.fabric_stock_movements m
      join public.fabric_production_order_items i on i.id=m.order_item_id
      where i.order_id=p_order) or exists(select 1 from public.fabric_faction_cut_plans c
      join public.fabric_production_order_items i on i.id=c.order_item_id where i.order_id=p_order)
    then raise exception 'A ordem já tem movimentos ou lotes. Confira a produção antes de cancelar.'; end if;
    update public.fabric_production_orders set status='CANCELADA' where id=p_order;
  else
    if p_due<(now() at time zone 'America/Sao_Paulo')::date or jsonb_typeof(p_lines) is distinct from 'array' then
      raise exception 'Confira o novo prazo e as quantidades.'; end if;
    if jsonb_array_length(p_lines)<>(select count(*) from public.fabric_production_order_items where order_id=p_order)
      or (select count(distinct x->>'id') from jsonb_array_elements(p_lines) x)<>jsonb_array_length(p_lines)
    then raise exception 'Confira os itens do pedido.'; end if;
    for line in select value from jsonb_array_elements(p_lines) order by value->>'id' loop
      select * into item from public.fabric_production_order_items where id=(line->>'id')::uuid and order_id=p_order for update;
      quantity := (line->>'quantity')::integer;
      if not found or quantity is null or quantity not between 1 and item.ordered_pieces
      then raise exception 'Revise dentro do saldo autorizado. Para aumentar, envie a diferença pelo Mapa.'; end if;
      if quantity<>item.ordered_pieces then
        perform public.fabric_faction_order_quantity(p_org,item.id,quantity);
      end if;
    end loop;
  end if;
  update private.fabric_faction_dispatches set due_on=coalesce(p_due,due_on),
    status=case when p_due is null then 'CANCELADO' else 'AGUARDANDO' end,
    revision=p_revision+1 where order_id=p_order;
  insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,note,offer)
    values(p_order,p_key,actor,case when p_due is null then 'CANCELADO' else 'AGUARDANDO' end,
      p_revision+1,trim(p_note),jsonb_build_object('due_on',p_due,'lines',p_lines));
end;
$$;

-- Preserve legacy orders and prevent external operational submissions before acceptance.
create function private.fabric_require_faction_acceptance()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.fabric_production_order_items i
    join private.fabric_faction_dispatches d on d.order_id=i.order_id
    where i.id=new.order_item_id and d.status<>'ACEITO')
  then raise exception 'A facção precisa aceitar o pedido antes de registrar a execução.'; end if;
  return new;
end;
$$;
create trigger fabric_faction_submissions_require_acceptance
  before insert on public.fabric_faction_submissions for each row execute function private.fabric_require_faction_acceptance();

create function private.fabric_keep_faction_dispatch_scope()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.fabric_production_order_items i
    join private.fabric_faction_dispatches d on d.order_id=i.order_id
    where i.id=new.order_item_id and new.profile_id is distinct from d.profile_id)
  then raise exception 'A conta deste pedido foi definida no envio pelo Mapa.'; end if;
  return new;
end;
$$;
create trigger fabric_faction_assignments_keep_dispatch_scope
  before insert or update on public.fabric_faction_assignments for each row execute function private.fabric_keep_faction_dispatch_scope();

revoke all on function public.fabric_faction_dispatch_send(uuid,date,date,text,uuid,jsonb),
  public.fabric_faction_dispatch_list(uuid),public.fabric_faction_dispatch_response(uuid,integer,uuid,text,text),
  public.fabric_faction_dispatch_revision(uuid,uuid,integer,uuid,date,jsonb,text) from public,anon;
grant execute on function public.fabric_faction_dispatch_send(uuid,date,date,text,uuid,jsonb),
  public.fabric_faction_dispatch_list(uuid),public.fabric_faction_dispatch_response(uuid,integer,uuid,text,text),
  public.fabric_faction_dispatch_revision(uuid,uuid,integer,uuid,date,jsonb,text) to authenticated;

create trigger fabric_dispatch_requires_acceptance_for_cut
  before insert on public.fabric_cut_batches for each row execute function private.fabric_require_faction_acceptance();
create trigger fabric_dispatch_requires_acceptance_for_dispatch
  before insert on public.fabric_stock_movements for each row
  when (new.movement_type='ENVIO_FACCAO') execute function private.fabric_require_faction_acceptance();
create trigger fabric_dispatch_requires_acceptance_for_cut_start
  before update of status on public.fabric_faction_cut_plans for each row
  when (old.status is distinct from new.status and new.status='INICIADO')
  execute function private.fabric_require_faction_acceptance();

create function public.fabric_faction_dispatch_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.inventory.view'),false)
  then raise exception 'Acesso não permitido.' using errcode='42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(summary)),'[]'::jsonb) from (
      select i.product_reference as reference,
        sum(i.ordered_pieces) filter(where d.status in ('AGUARDANDO','AJUSTE') and o.status='ABERTA') as waiting,
        sum(greatest(0,i.ordered_pieces-r.finished)) filter(
          where d.status='ACEITO' and o.status in ('ABERTA','PARCIAL','ENVIADA')) as accepted,
        sum(r.delivered) as delivered
      from private.fabric_faction_dispatches d
      join public.fabric_production_orders o on o.id=d.order_id and o.organization_id=d.organization_id
      join public.fabric_production_order_items i on i.order_id=o.id and i.organization_id=d.organization_id
      cross join lateral (
        select coalesce(sum(v.accepted_pieces+v.rejected_pieces),0) as finished,
          coalesce(sum(v.accepted_pieces),0) as delivered
        from public.fabric_faction_returns v where v.order_item_id=i.id and v.organization_id=d.organization_id
      ) r
      where d.organization_id=p_org and (o.status<>'CANCELADA' or r.delivered>0)
      group by i.product_reference
    ) summary
  );
end;
$$;
revoke all on function public.fabric_faction_dispatch_summary(uuid) from public,anon;
grant execute on function public.fabric_faction_dispatch_summary(uuid) to authenticated;
