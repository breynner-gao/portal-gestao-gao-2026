insert into public.permission_catalog(code,module,resource,action,label)
values ('textiles.inventory.receive','textiles','inventory','receive','Registrar recebimento de tecido por NF')
on conflict (code) do nothing;

insert into public.member_permissions(membership_id,permission_code,allowed)
select m.id,'textiles.inventory.receive',true
from public.memberships m
join public.profiles p on p.id=m.profile_id
join public.organizations o on o.id=m.organization_id
where p.username='dionedpx' and p.active and m.active and m.role_name='Facção' and o.active and o.kind='gao'
on conflict (membership_id,permission_code) do update set allowed=true;

create function private.faction_receipt_catalog(p_org uuid)
returns table(id uuid,code text,name text,supplier text)
language sql stable security definer set search_path='' as $$
  select f.id,f.code,f.name,coalesce(nullif(s.trade_name,''),s.legal_name)
  from public.fabric_catalog f
  join public.fabric_suppliers s on s.id=f.supplier_id and s.organization_id=f.organization_id
  where f.organization_id=p_org and f.active and f.homologated and not f.internal_only
    and exists(select 1 from public.profiles p where p.id=auth.uid() and p.active)
    and public.fabric_user_has_permission(p_org,'textiles.inventory.receive')
  order by f.name,f.code;
$$;

create function public.faction_receipt_catalog(p_org uuid)
returns table(id uuid,code text,name text,supplier text)
language sql stable security invoker set search_path='' as $$
  select * from private.faction_receipt_catalog(p_org);
$$;

create function private.faction_intake_invoice(p_org uuid,p_fabric uuid,p_invoice text,p_lot text,
  p_meters numeric,p_price numeric,p_received date)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  supplier uuid;
  lot_id uuid;
  receipt_key text;
begin
  if not exists(select 1 from public.profiles p where p.id=auth.uid() and p.active)
    or not public.fabric_user_has_permission(p_org,'textiles.inventory.receive') then
    raise exception 'Sem permissão para registrar recebimento de tecido.' using errcode='42501';
  end if;
  if nullif(btrim(p_invoice),'') is null or length(p_invoice)>80 or nullif(btrim(p_lot),'') is null or length(p_lot)>120
    or p_meters is null or p_meters<=0 or p_meters>999999999 or p_meters<>round(p_meters,3)
    or p_price is null or p_price<0 or p_price>999999 or p_price<>round(p_price,4)
    or p_received is null or p_received>(current_timestamp at time zone 'America/Sao_Paulo')::date then
    raise exception 'Confira a nota, o lote, a metragem, o preço e a data do recebimento.';
  end if;
  select f.supplier_id into supplier
  from public.fabric_catalog f
  where f.id=p_fabric and f.organization_id=p_org and f.active and f.homologated and not f.internal_only;
  if supplier is null then raise exception 'Selecione um tecido homologado com fornecedor cadastrado.'; end if;

  receipt_key:='fabric-receipt-'||p_fabric::text||'-'||
    regexp_replace(upper(btrim(p_lot)),'[^A-Z0-9]+','-','g')||'-'||
    regexp_replace(upper(btrim(p_invoice)),'[^A-Z0-9]+','-','g');
  perform pg_advisory_xact_lock(hashtextextended(p_org::text||':'||receipt_key,0));
  if exists(select 1 from public.fabric_lots l where l.organization_id=p_org and
    (l.idempotency_key=receipt_key or (l.fabric_id=p_fabric and upper(btrim(l.lot_code))=upper(btrim(p_lot))
      and upper(btrim(l.invoice_number))=upper(btrim(p_invoice))))) then
    return false;
  end if;

  insert into public.fabric_lots(organization_id,fabric_id,supplier_id,lot_code,invoice_number,quantity_received_m,
    purchase_price_per_m,freight_cost,other_cost,effective_price_per_m,received_date,quality_status,idempotency_key,created_by)
  values(p_org,p_fabric,supplier,btrim(p_lot),btrim(p_invoice),p_meters,p_price,0,0,p_price,p_received,'PENDENTE',receipt_key,auth.uid())
  on conflict (organization_id,idempotency_key) do nothing
  returning id into lot_id;
  if lot_id is null then return false; end if;

  insert into public.fabric_stock_movements(organization_id,lot_id,movement_type,quantity_m,stock_delta_m,
    reserved_delta_m,unit_cost_per_m,idempotency_key,notes,created_by)
  values(p_org,lot_id,'RECEBIMENTO',p_meters,p_meters,0,p_price,receipt_key||':entrada','Entrada do lote recebido por NF.',auth.uid());
  return true;
end;
$$;

create function public.faction_intake_invoice(p_org uuid,p_fabric uuid,p_invoice text,p_lot text,
  p_meters numeric,p_price numeric,p_received date)
returns boolean language sql security invoker set search_path='' as $$
  select private.faction_intake_invoice(p_org,p_fabric,p_invoice,p_lot,p_meters,p_price,p_received);
$$;

revoke all on function private.faction_receipt_catalog(uuid), public.faction_receipt_catalog(uuid),
  private.faction_intake_invoice(uuid,uuid,text,text,numeric,numeric,date),
  public.faction_intake_invoice(uuid,uuid,text,text,numeric,numeric,date) from public,anon;
grant execute on function private.faction_receipt_catalog(uuid), public.faction_receipt_catalog(uuid),
  private.faction_intake_invoice(uuid,uuid,text,text,numeric,numeric,date),
  public.faction_intake_invoice(uuid,uuid,text,text,numeric,numeric,date) to authenticated;
