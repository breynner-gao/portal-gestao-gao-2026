-- Novas OCs recebem código único por organização/ano; códigos antigos ficam intactos.
create table private.textile_purchase_counters (
 organization_id uuid not null references public.organizations(id),
 order_year integer not null check(order_year between 1900 and 9999),
 last_number bigint not null check(last_number>0),
 primary key(organization_id,order_year)
);
alter table private.textile_purchase_counters enable row level security;
revoke all on private.textile_purchase_counters from public,anon,authenticated;

create function private.next_textile_purchase_number(p_org uuid,p_date date)
returns text language plpgsql security definer set search_path='' as $$
declare yr integer:=extract(year from coalesce(p_date,(now() at time zone 'America/Sao_Paulo')::date)); seq bigint; code text;
begin
 if auth.uid() is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.inventory.manage'),false) then
  raise exception 'Sem permissão para registrar compras.' using errcode='42501';
 end if;
 loop
  insert into private.textile_purchase_counters(organization_id,order_year,last_number) values(p_org,yr,1)
  on conflict(organization_id,order_year) do update set last_number=private.textile_purchase_counters.last_number+1
  returning last_number into seq;
  code:='OC-'||yr::text||'-'||lpad(seq::text,greatest(6,length(seq::text)),'0');
  if not exists(select 1 from public.fabric_purchase_orders where organization_id=p_org and order_number=code)
    and not exists(select 1 from public.linen_ready_orders where organization_id=p_org and order_number=code) then return code; end if;
 end loop;
end;
$$;
revoke all on function private.next_textile_purchase_number(uuid,date) from public,anon;
grant execute on function private.next_textile_purchase_number(uuid,date) to authenticated;

-- Pedido em peças: uma requisição representa a OC completa e todas as suas linhas.
-- Os itens continuam nas tabelas existentes para preservar estoque, custos e recebimentos.
create table private.linen_ready_order_requests (
 request_id uuid primary key,
 organization_id uuid not null references public.organizations(id),
 payload jsonb not null,
 result jsonb not null,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
alter table private.linen_ready_order_requests enable row level security;
revoke all on private.linen_ready_order_requests from public,anon,authenticated;

create function private.linen_ready_create_order(p_org uuid,p_request uuid,p_supplier uuid,
 p_ordered_date date,p_expected_date date,p_notes text,p_lines jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 request_row private.linen_ready_order_requests;
 payload jsonb; line jsonb; normalized jsonb:='[]'::jsonb; ids jsonb:='[]'::jsonb; saved jsonb; result jsonb;
 code text; quantity integer; price numeric; pieces bigint:=0; amount numeric:=0; ref text; name text;
 ordered_on date:=coalesce(p_ordered_date,(now() at time zone 'America/Sao_Paulo')::date);
begin
 if auth.uid() is null or not coalesce(public.fabric_user_has_permission(p_org,'textiles.inventory.manage'),false) then
  raise exception 'Sem permissão para compras de enxoval.' using errcode='42501';
 end if;
 if p_request is null or p_supplier is null then raise exception 'Fornecedor e identificação da OC são obrigatórios.'; end if;
 if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Informe os itens da OC.'; end if;
 if jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'A OC deve ter entre 1 e 100 itens.'; end if;
 for line in select value from jsonb_array_elements(p_lines) loop
  ref:=btrim(line->>'productReference'); name:=btrim(line->>'productName');
  if coalesce(length(ref),0) not between 1 and 150 or coalesce(length(name),0) not between 1 and 300 then raise exception 'Selecione a referência e descrição de cada peça.'; end if;
  if coalesce(line->>'quantity','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Informe quantidades inteiras positivas por item.'; end if;
  if coalesce(line->>'unitPrice','') !~ '^[0-9]{1,10}(\.[0-9]{1,4})?$' then raise exception 'Preço por peça inválido.'; end if;
  quantity:=(line->>'quantity')::integer; price:=(line->>'unitPrice')::numeric;
  if exists(select 1 from jsonb_array_elements(normalized) item where item->>'productReference'=ref) then raise exception 'Peça repetida na OC. Reúna a quantidade na mesma linha.'; end if;
  normalized:=normalized||jsonb_build_array(jsonb_build_object('productReference',ref,'productName',name,'quantity',quantity,'unitPrice',price));
  pieces:=pieces+quantity; amount:=amount+round(quantity*price,2);
 end loop;
 payload:=jsonb_build_object('supplier',p_supplier,'orderedDate',ordered_on,'expectedDate',p_expected_date,'notes',nullif(btrim(p_notes),''),'lines',normalized);
 -- Mesmo bloqueio dos recebimentos/edições existentes; retries criam no máximo uma OC.
 perform pg_advisory_xact_lock(hashtextextended(p_org::text,879));
 select * into request_row from private.linen_ready_order_requests where request_id=p_request;
 if found then
  if request_row.organization_id<>p_org or request_row.payload is distinct from payload then raise exception 'Esta OC já foi registrada com outros dados. Atualize a lista.'; end if;
  return request_row.result||jsonb_build_object('created',false);
 end if;
 if not exists(select 1 from public.fabric_suppliers where id=p_supplier and organization_id=p_org and active) then raise exception 'Fornecedor não encontrado ou inativo.'; end if;
 code:=private.next_textile_purchase_number(p_org,ordered_on);
 for line in select value from jsonb_array_elements(normalized) loop
  saved:=private.linen_ready_purchase(p_org,'create',line||jsonb_build_object('id',gen_random_uuid(),'supplierId',p_supplier,
   'orderNumber',code,'orderedDate',ordered_on,'expectedDate',p_expected_date,'notes',nullif(btrim(p_notes),'')));
  ids:=ids||jsonb_build_array(saved->>'id');
 end loop;
 result:=jsonb_build_object('order_number',code,'created',true,'item_count',jsonb_array_length(normalized),'ordered_pieces',pieces,'total_value',amount,'order_ids',ids);
 insert into private.linen_ready_order_requests(request_id,organization_id,payload,result,created_by) values(p_request,p_org,payload,result,auth.uid());
 insert into public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,after_data,source)
 values(auth.uid(),p_org,'enxoval','linen_ready_purchase_order',p_request::text,'create',result||jsonb_build_object('lines',normalized),'portal');
 return result;
end;
$$;
revoke all on function private.linen_ready_create_order(uuid,uuid,uuid,date,date,text,jsonb) from public,anon;
grant execute on function private.linen_ready_create_order(uuid,uuid,uuid,date,date,text,jsonb) to authenticated;
create function public.linen_ready_create_order(p_org uuid,p_request uuid,p_supplier uuid,
 p_ordered_date date,p_expected_date date,p_notes text,p_lines jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select private.linen_ready_create_order(p_org,p_request,p_supplier,p_ordered_date,p_expected_date,p_notes,p_lines)
$$;
revoke all on function public.linen_ready_create_order(uuid,uuid,uuid,date,date,text,jsonb) from public,anon;
grant execute on function public.linen_ready_create_order(uuid,uuid,uuid,date,date,text,jsonb) to authenticated;

-- Tecidos já têm vários itens. Número ausente passa a ser gerado no banco.
-- Clientes antigos que ainda enviam um número continuam compatíveis.
create or replace function public.fabric_create_purchase_order_with_payment(
 p_organization_id uuid,p_supplier_id uuid,p_order_number text,p_ordered_date date,p_expected_date date,
 p_lines jsonb,p_notes text,p_idempotency_key text,p_payment_terms text,p_payment_days integer[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb; code text:=nullif(btrim(p_order_number),''); existing public.fabric_purchase_orders;
begin
 if auth.uid() is null or not coalesce(public.fabric_user_has_permission(p_organization_id,'textiles.inventory.manage'),false) then raise exception 'Sem permissão para registrar pedido de tecido.' using errcode='42501'; end if;
 if p_idempotency_key is null or length(btrim(p_idempotency_key))<8 then raise exception 'Identificação da OC inválida.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_organization_id::text||':'||p_idempotency_key,880));
 if code is null then
  select * into existing from public.fabric_purchase_orders where organization_id=p_organization_id and idempotency_key=p_idempotency_key;
  code:=coalesce(existing.order_number,private.next_textile_purchase_number(p_organization_id,p_ordered_date));
 end if;
 result:=public.fabric_create_purchase_order(p_organization_id,p_supplier_id,code,p_ordered_date,p_expected_date,p_lines,p_notes,p_idempotency_key);
 if (result->>'created')::boolean then
  update public.fabric_purchase_orders set payment_terms=nullif(btrim(p_payment_terms),''),payment_days=p_payment_days
  where id=(result->>'purchase_order_id')::uuid and organization_id=p_organization_id;
 end if;
 return result||jsonb_build_object('order_number',code);
end;
$$;
