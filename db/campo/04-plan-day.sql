DO $$BEGIN IF (pg_control_system()).system_identifier::text<>'7678069749886157684' THEN RAISE EXCEPTION 'Somente produção autorizada';END IF;END$$;
-- Materializa as tarefas futuras do piloto; não inicia, encerra ou muda rotas existentes.
CREATE FUNCTION private.campo_prepare_day(p_day date) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 IF p_day IS DISTINCT FROM(now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Preparação somente para hoje';END IF;
 IF current_setting('campo.preparing',true)='on' THEN RETURN;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('campo_day:'||p_day::text,0));
 PERFORM set_config('campo.preparing','on',true);
 INSERT INTO public.laundry_deliveries(schedule_id,sector_id,service_date,scheduled_at,status)
 SELECT ds.id,ds.sector_id,p_day,(p_day+ds.scheduled_time) AT TIME ZONE 'America/Sao_Paulo','PENDENTE'
 FROM public.campo_assignments a JOIN public.campo_operators op ON op.profile_id=a.profile_id AND op.active JOIN public.profiles p ON p.id=op.profile_id AND p.active
 JOIN public.laundry_delivery_schedules ds ON ds.id=a.schedule_id JOIN public.laundry_sectors s ON s.id=ds.sector_id AND s.active JOIN public.laundry_units u ON u.id=s.unit_id AND u.active JOIN public.laundry_clients c ON c.id=u.client_id AND c.code='01' AND c.active
 WHERE a.kind='delivery' AND a.active AND ds.active AND ds.weekday=extract(dow FROM p_day)::integer AND coalesce((to_jsonb(ds)->>'effective_from')::date,'-infinity'::date)<=p_day
 AND NOT EXISTS(SELECT 1 FROM public.laundry_deliveries d WHERE d.schedule_id=ds.id AND d.service_date=p_day);
 INSERT INTO public.laundry_collection_runs_v2(schedule_id,client_id,sector_id,service_date,shift,status)
 SELECT cs.id,cs.client_id,cs.sector_id,p_day,cs.shift,'PENDENTE'
 FROM public.campo_assignments a JOIN public.campo_operators op ON op.profile_id=a.profile_id AND op.active JOIN public.profiles p ON p.id=op.profile_id AND p.active
 JOIN public.laundry_collection_schedules_v2 cs ON cs.id=a.schedule_id JOIN public.laundry_sectors s ON s.id=cs.sector_id AND s.active JOIN public.laundry_clients c ON c.id=cs.client_id AND c.code='01' AND c.active
 WHERE a.kind='collection' AND a.active AND cs.active AND cs.weekday=extract(dow FROM p_day)::integer AND coalesce((to_jsonb(cs)->>'effective_from')::date,'-infinity'::date)<=p_day
 ON CONFLICT(schedule_id,service_date) DO NOTHING;
 PERFORM set_config('campo.preparing','off',true);
 PERFORM private.campo_materialize();
END$$;
CREATE OR REPLACE FUNCTION private.campo_route_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 IF coalesce(current_setting('campo.preparing',true),'off')<>'on' THEN PERFORM private.campo_prepare_day((now() AT TIME ZONE 'America/Sao_Paulo')::date);END IF;
 RETURN NULL;
END$$;
REVOKE ALL ON FUNCTION private.campo_prepare_day(date),private.campo_route_created() FROM PUBLIC,anon,authenticated;
-- A tarefa automática existente é preservada. Só materializa programações atribuídas.
SELECT private.campo_prepare_day((now() AT TIME ZONE 'America/Sao_Paulo')::date);
