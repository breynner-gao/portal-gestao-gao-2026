DO $$BEGIN IF(pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Somente homologacao';END IF;END$$;
CREATE OR REPLACE FUNCTION public.homolog_generate_routes(p_date date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;n integer;
BEGIN
 IF NOT private.homolog_window_editor(true) THEN RAISE EXCEPTION 'Somente o Administrador pode gerar rotas do dia.' USING ERRCODE='42501';END IF;
 IF p_date IS DISTINCT FROM(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Este botão gera somente rotas de hoje.' USING ERRCODE='22023';END IF;
 result:=private.sync_laundry_delivery_windows_at(p_date,now());
 INSERT INTO public.laundry_delivery_items(delivery_id,product_id,planned_quantity,delivered_quantity)
 SELECT d.id,i.product_id,i.quantity,0 FROM public.laundry_deliveries d JOIN public.laundry_delivery_schedule_items i ON i.schedule_id=d.schedule_id
 WHERE d.service_date=p_date AND NOT EXISTS(SELECT 1 FROM public.laundry_delivery_items x WHERE x.delivery_id=d.id AND x.product_id=i.product_id);
 GET DIAGNOSTICS n=ROW_COUNT;
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','rotas',p_date::text,'gerar','{}',result||jsonb_build_object('itens_complementados',n),'Geração manual de homologação pela rotina unificada; automações continuam desligadas.','portal');
 RETURN jsonb_build_object('date',p_date,'deliveries',(result->>'generated')::integer,'collections',(result->>'collections_generated')::integer,'items',n);
END$$;
REVOKE ALL ON FUNCTION public.homolog_generate_routes(date) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.homolog_generate_routes(date) TO authenticated;
