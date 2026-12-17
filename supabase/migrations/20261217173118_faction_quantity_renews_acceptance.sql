-- Quantity edits preserve the recipient, due date and all previous acceptance events.
-- Existing permission checks and production/reservation limits remain enforced.
create or replace function private.fabric_faction_order_quantity(p_org uuid,p_item uuid,p_quantity integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  item public.fabric_production_order_items;
  cut_pieces bigint;
  delivered_pieces bigint;
  planned_pieces bigint;
  reserved numeric;
begin
  if auth.uid() is null or not public.fabric_user_has_permission(p_org,'textiles.production.manage') then
    raise exception 'Sem permissão para alterar a ordem.' using errcode='42501';
  end if;
  if p_quantity is null or p_quantity<1 then raise exception 'Informe a quantidade de peças.'; end if;
  -- Same first lock as response/revision: serialize quantity changes with acceptance.
  perform 1 from private.fabric_faction_dispatches d
    join public.fabric_production_order_items i on i.order_id=d.order_id
    where i.id=p_item and i.organization_id=p_org for update of d;
  select * into item from public.fabric_production_order_items where id=p_item and organization_id=p_org for update;
  if item.id is null or not exists(select 1 from public.fabric_production_orders o
    where o.id=item.order_id and o.organization_id=p_org and o.status not in ('CONCLUIDA','CANCELADA')) then raise exception 'Ordem indisponível para alteração.'; end if;
  if p_quantity=item.ordered_pieces then return; end if;
  perform 1 from public.fabric_lots l where l.organization_id=p_org and l.id in (
    select m.lot_id from public.fabric_stock_movements m where m.organization_id=p_org and m.order_item_id=p_item)
    order by l.id for update;
  select coalesce(sum(produced_pieces),0) into cut_pieces from public.fabric_cut_batches where organization_id=p_org and order_item_id=p_item;
  select coalesce(sum(accepted_pieces+rejected_pieces),0) into delivered_pieces from public.fabric_faction_returns where organization_id=p_org and order_item_id=p_item;
  select coalesce(sum(pieces),0) into planned_pieces from public.fabric_faction_cut_plans where organization_id=p_org and order_item_id=p_item and status in ('PLANEJADO','INICIADO');
  select coalesce(sum(reserved_delta_m),0) into reserved from public.fabric_stock_movements where organization_id=p_org and order_item_id=p_item;
  if p_quantity<greatest(cut_pieces,delivered_pieces)+planned_pieces then raise exception 'A quantidade não pode ficar abaixo das peças já comprometidas.'; end if;
  if p_quantity<item.ordered_pieces and reserved>round((p_quantity-greatest(cut_pieces,delivered_pieces))*item.consumption_m_per_piece,3) then
    raise exception 'Libere o excedente da reserva antes de reduzir a quantidade.';
  end if;
  update public.fabric_production_order_items set ordered_pieces=p_quantity where id=p_item and organization_id=p_org;
end;
$$;

create function private.fabric_dispatch_quantity_changed()
returns trigger language plpgsql security definer set search_path='' as $$
declare d private.fabric_faction_dispatches; offer jsonb; actor uuid:=auth.uid();
begin
 select * into d from private.fabric_faction_dispatches where order_id=new.order_id for update;
 if not found then return new; end if;
 if actor is null or not coalesce(public.fabric_user_has_permission(new.organization_id,'textiles.production.manage'),false)
 then raise exception 'Sem permissão para atualizar o pedido da facção.' using errcode='42501'; end if;
 if d.organization_id<>new.organization_id or d.status='CANCELADO' or not exists(
   select 1 from public.fabric_production_orders where id=new.order_id and status in ('ABERTA','PARCIAL','ENVIADA'))
 then raise exception 'Pedido encerrado; a quantidade não pode ser alterada.'; end if;
 select jsonb_build_object('due_on',d.due_on,'lines',jsonb_agg(jsonb_build_object(
   'id',id,'reference',product_reference,'quantity',ordered_pieces) order by product_reference)) into offer
 from public.fabric_production_order_items where order_id=new.order_id and organization_id=d.organization_id;
 update private.fabric_faction_dispatches set revision=revision+1,status='AGUARDANDO' where order_id=d.order_id;
 insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,note,offer)
 values(d.order_id,gen_random_uuid(),actor,'AGUARDANDO',d.revision+1,
   format('Novo aceite solicitado: referência %s alterada de %s para %s peças. O histórico anterior foi preservado.',new.product_reference,old.ordered_pieces,new.ordered_pieces),offer);
 return new;
end;
$$;
revoke all on function private.fabric_dispatch_quantity_changed() from public,anon,authenticated;
create trigger fabric_dispatch_quantity_changed
 after update of ordered_pieces on public.fabric_production_order_items
 for each row when(old.ordered_pieces is distinct from new.ordered_pieces)
 execute function private.fabric_dispatch_quantity_changed();

create or replace function public.fabric_faction_dispatch_list(p_org uuid)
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
      'can_respond',d.profile_id=auth.uid(),
      'can_admin_accept',d.profile_id<>auth.uid() and private.access_is_admin(d.organization_id),
      'lines',(select jsonb_agg(jsonb_build_object(
        'id',i.id,'reference',i.product_reference,'name',i.product_name,'quantity',i.ordered_pieces,
        'delivered',(select coalesce(sum(r.accepted_pieces),0) from public.fabric_faction_returns r
          where r.order_item_id=i.id and r.organization_id=d.organization_id)
      ) order by i.product_reference) from public.fabric_production_order_items i
        where i.order_id=o.id and i.organization_id=d.organization_id),
      'events',(select jsonb_agg(jsonb_build_object('status',e.status,'note',e.note,'at',e.happened_at,
        'revision',e.revision,'author',author.full_name,'administrative',coalesce((e.offer->>'administrative')::boolean,false),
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

create or replace function public.fabric_faction_dispatch_response(p_order uuid,p_revision integer,p_key uuid,p_action text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare
  d private.fabric_faction_dispatches;
  actor uuid := auth.uid();
  administrative boolean;
begin
  select dispatch.* into d from private.fabric_faction_dispatches dispatch
    join public.profiles p on p.id=dispatch.profile_id and p.active
    join public.organizations org on org.id=dispatch.organization_id and org.active
    where dispatch.order_id=p_order and (dispatch.profile_id=actor or private.access_is_admin(dispatch.organization_id)) for update of dispatch;
  if not found then raise exception 'Pedido indisponível para esta conta.' using errcode='42501'; end if;
  administrative:=d.profile_id<>actor;
  if administrative and (p_action is distinct from 'ACEITO' or nullif(trim(p_note),'') is null) then
    raise exception 'Informe a justificativa do aceite administrativo.';
  end if;
  if exists(select 1 from private.fabric_faction_dispatch_events e where
      e.order_id=p_order and e.action_id=p_key and e.actor_id=actor and e.revision=p_revision and e.status=p_action)
  then return; end if;
  if p_key is null or p_action is null or p_action not in ('ACEITO','AJUSTE') or
    length(coalesce(trim(p_note),''))>1000 or (p_action='AJUSTE' and nullif(trim(p_note),'') is null)
  then raise exception 'Informe o motivo do ajuste ou confirme o aceite.'; end if;
  if d.revision is distinct from p_revision or d.status<>'AGUARDANDO' or not exists (
    select 1 from public.fabric_production_orders o where o.id=p_order and o.status in ('ABERTA','PARCIAL','ENVIADA')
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
  insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,note,offer)
    values(p_order,p_key,actor,p_action,p_revision,case when administrative then '[Aceite administrativo GAO] '||trim(p_note) else nullif(trim(p_note),'') end,case when administrative then jsonb_build_object('administrative',true) else null end);
end;
$$;

create or replace function public.fabric_faction_dispatch_revision(p_org uuid,p_order uuid,p_revision integer,p_key uuid,p_due date,p_lines jsonb,p_note text)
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
    order_id=p_order and action_id=p_key and actor_id=actor and revision>p_revision)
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
  -- Quantity triggers may append intermediate versions inside this transaction.
  -- Never overwrite their numbers or the original offer.
  select * into d from private.fabric_faction_dispatches where order_id=p_order for update;
  update private.fabric_faction_dispatches set due_on=coalesce(p_due,due_on),
    status=case when p_due is null then 'CANCELADO' else 'AGUARDANDO' end,
    revision=d.revision+1 where order_id=p_order;
  insert into private.fabric_faction_dispatch_events(order_id,action_id,actor_id,status,revision,note,offer)
    values(p_order,p_key,actor,case when p_due is null then 'CANCELADO' else 'AGUARDANDO' end,
      d.revision+1,trim(p_note),jsonb_build_object('due_on',p_due,'lines',p_lines));
end;
$$;

create or replace function public.fabric_faction_dispatch_summary(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.inventory.view'),false)
  then raise exception 'Acesso não permitido.' using errcode='42501'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(summary)),'[]'::jsonb) from (
      select i.product_reference as reference,
        sum(i.ordered_pieces) filter(where d.status in ('AGUARDANDO','AJUSTE') and o.status in ('ABERTA','PARCIAL','ENVIADA')) as waiting,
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
