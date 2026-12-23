CREATE OR REPLACE FUNCTION public.homolog_generate_routes(p_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE delivery_count integer:=0;collection_count integer:=0;item_count integer:=0;
BEGIN
 IF NOT private.homolog_window_editor(true) THEN RAISE EXCEPTION 'Somente o Administrador pode gerar rotas do dia.' USING ERRCODE='42501';END IF;
 IF p_date IS DISTINCT FROM (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Este botão gera somente as rotas do dia de hoje.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('homolog_routes_'||p_date::text));
 delivery_count:=coalesce((private.sync_laundry_delivery_windows_at(p_date,now())->>'generated')::integer,0);
 INSERT INTO public.laundry_delivery_items(delivery_id,product_id,planned_quantity,delivered_quantity)
 SELECT d.id,i.product_id,i.quantity,0 FROM public.laundry_deliveries d JOIN public.laundry_delivery_schedule_items i ON i.schedule_id=d.schedule_id
 WHERE d.service_date=p_date AND NOT EXISTS(SELECT 1 FROM public.laundry_delivery_items t WHERE t.delivery_id=d.id AND t.product_id=i.product_id);
 GET DIAGNOSTICS item_count=ROW_COUNT;
 INSERT INTO public.laundry_collection_runs_v2(schedule_id,client_id,sector_id,service_date,shift,status)
 SELECT s.id,s.client_id,s.sector_id,p_date,s.shift,'PENDENTE'
 FROM public.laundry_collection_schedules_v2 s JOIN public.laundry_sectors x ON x.id=s.sector_id JOIN public.laundry_units u ON u.id=x.unit_id JOIN public.laundry_clients c ON c.id=u.client_id
 WHERE s.active AND x.active AND u.active AND c.active AND s.weekday=extract(dow FROM p_date)
 AND NOT EXISTS(SELECT 1 FROM public.laundry_collection_runs_v2 r WHERE r.schedule_id=s.id AND r.service_date=p_date);
 GET DIAGNOSTICS collection_count=ROW_COUNT;
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','rotas',p_date::text,'gerar','{}',jsonb_build_object('entregas',delivery_count,'coletas',collection_count,'itens',item_count),'Geração manual; automações desligadas. Rotas existentes preservadas.','portal');
 RETURN jsonb_build_object('date',p_date,'deliveries',delivery_count,'collections',collection_count,'items',item_count);
END $function$
