CREATE OR REPLACE FUNCTION private.guard_laundry_delivery_lifecycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE internal_call boolean:=auth.uid() IS NULL AND coalesce(current_setting('role',true),'none') IN ('none','postgres','service_role');
 context text:=coalesce(current_setting('sgq.delivery_lifecycle',true),'');
 terminal boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  terminal:=OLD.status IN ('CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE','NAO_REALIZADA','CANCELADO');
  IF terminal AND NEW.status IS DISTINCT FROM OLD.status AND NOT(internal_call AND context='repair') THEN
   RAISE EXCEPTION 'Esta rota já foi encerrada. Solicite uma revisão administrativa com histórico.' USING ERRCODE='23514';
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
   IF (NEW.closure_reason,NEW.closed_at,NEW.closed_by,NEW.closure_source) IS DISTINCT FROM (OLD.closure_reason,OLD.closed_at,OLD.closed_by,OLD.closure_source) THEN
    RAISE EXCEPTION 'Os dados do encerramento não podem ser alterados isoladamente.' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
  END IF;
 END IF;
 IF NEW.status IN ('NAO_ENTREGUE','NAO_HOUVE_ENTREGA') THEN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'O registro de Não entregue exige um usuário identificado.' USING ERRCODE='42501';END IF;
  IF nullif(btrim(NEW.closure_reason),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo de Não entregue.' USING ERRCODE='23514';END IF;
  NEW.closure_reason:=btrim(NEW.closure_reason);NEW.closed_by:=auth.uid();NEW.closed_at:=clock_timestamp();NEW.closure_source:='manual';
 ELSIF TG_OP='UPDATE' AND OLD.status='PENDENTE_REVISAO' AND NEW.status='NAO_REALIZADA' AND current_setting('sgq.route_review',true)='resolve' THEN
  IF NOT EXISTS(SELECT 1 FROM public.laundry_route_reviews r WHERE r.delivery_id=OLD.id AND r.status='ABERTA' AND private.can_review_laundry_client(r.client_id)) OR nullif(btrim(NEW.closure_reason),'') IS NULL THEN RAISE EXCEPTION 'Revisão exige supervisor e justificativa.' USING ERRCODE='42501';END IF;
  NEW.closed_at:=clock_timestamp();NEW.closed_by:=auth.uid();NEW.closure_source:='revisao_supervisor';
 ELSIF NEW.status='NAO_REALIZADA' THEN
  IF NOT(internal_call AND context='end_of_day') OR NEW.closure_reason IS DISTINCT FROM 'Encerrada automaticamente - sem lançamento'
   OR (TG_OP='UPDATE' AND OLD.status<>'PENDENTE') OR NEW.closed_at IS NULL
   OR (NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::date<>NEW.service_date
   OR (NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::time<time '23:59' THEN
   RAISE EXCEPTION 'O encerramento automático ocorre somente às 23:59 para rotas pendentes.' USING ERRCODE='23514';
  END IF;
  NEW.closed_by:=NULL;NEW.closure_source:='automatico';
 ELSIF internal_call AND context='repair' THEN
  NEW.closure_reason:=NULL;NEW.closed_at:=NULL;NEW.closed_by:=NULL;NEW.closure_source:=NULL;
 ELSIF TG_OP='INSERT' OR (NEW.closure_reason,NEW.closed_at,NEW.closed_by,NEW.closure_source) IS DISTINCT FROM (OLD.closure_reason,OLD.closed_at,OLD.closed_by,OLD.closure_source) THEN
  NEW.closure_reason:=NULL;NEW.closed_at:=NULL;NEW.closed_by:=NULL;NEW.closure_source:=NULL;
 END IF;
 IF TG_OP='UPDATE' THEN NEW.updated_at:=coalesce(NEW.closed_at,clock_timestamp());END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION private.generate_laundry_delivery_routes_at(p_service_date date, p_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s record;d_id uuid;generated integer:=0;expired integer:=0;local_date date:=(p_at AT TIME ZONE 'America/Sao_Paulo')::date;local_time time:=(p_at AT TIME ZONE 'America/Sao_Paulo')::time;
BEGIN
 IF p_service_date IS NULL OR p_at IS NULL THEN RAISE EXCEPTION 'Data e instante obrigatórios';END IF;
 IF p_service_date IS DISTINCT FROM local_date THEN RETURN jsonb_build_object('generated',0,'expired',0,'service_date',p_service_date);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.delivery-day/'||p_service_date::text,0));
 FOR s IN SELECT ds.* FROM public.laundry_delivery_schedules ds JOIN public.laundry_sectors sec ON sec.id=ds.sector_id JOIN public.laundry_units unit ON unit.id=sec.unit_id JOIN public.laundry_clients cli ON cli.id=unit.client_id WHERE ds.active AND sec.active AND unit.active AND cli.active AND weekday=extract(dow FROM p_service_date)::integer
 AND (p_service_date<local_date OR (shift='MANHA' AND local_time>=time '03:00') OR (shift='TARDE' AND local_time>=time '12:01') OR (shift='NOITE' AND local_time>=time '17:01')) ORDER BY ds.id LOOP
  -- Same key used by the duplicate-prevention trigger. Lock before looking up the row.
  PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||'/'||p_service_date::text,0));
  SELECT id INTO d_id FROM public.laundry_deliveries WHERE schedule_id=s.id AND service_date=p_service_date ORDER BY created_at,id LIMIT 1;
  IF d_id IS NULL THEN
   INSERT INTO public.laundry_deliveries(schedule_id,sector_id,service_date,scheduled_at,status,timing_pending)
   VALUES(s.id,s.sector_id,p_service_date,(p_service_date+s.scheduled_time) AT TIME ZONE 'America/Sao_Paulo','PENDENTE',s.timing_pending) RETURNING id INTO d_id;
   INSERT INTO public.laundry_delivery_items(delivery_id,product_id,planned_quantity,delivered_quantity)
   SELECT d_id,product_id,quantity,0 FROM public.laundry_delivery_schedule_items WHERE schedule_id=s.id;
   generated:=generated+1;
  END IF;
 END LOOP;
 -- A late window stays open. Only pending routes close at 23:59, including unresolved windows.
 expired:=0;
 RETURN jsonb_build_object('generated',generated,'expired',expired,'service_date',p_service_date,'local_time',p_at AT TIME ZONE 'America/Sao_Paulo','at',p_at);
END $function$;

REVOKE ALL ON FUNCTION private.generate_laundry_delivery_routes_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.generate_laundry_collection_routes_at(p_day date,p_at timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;tm time:=(p_at AT TIME ZONE 'America/Sao_Paulo')::time;
BEGIN
 IF p_day IS DISTINCT FROM(p_at AT TIME ZONE 'America/Sao_Paulo')::date THEN RETURN 0;END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.collection-day/'||p_day::text,0));
 INSERT INTO public.laundry_collection_runs_v2(schedule_id,client_id,sector_id,service_date,shift,status,timing_pending)
 SELECT s.id,s.client_id,s.sector_id,p_day,s.shift,'PENDENTE',s.timing_pending
 FROM public.laundry_collection_schedules_v2 s JOIN public.laundry_sectors x ON x.id=s.sector_id
 JOIN public.laundry_units u ON u.id=x.unit_id JOIN public.laundry_clients c ON c.id=u.client_id
 WHERE s.active AND x.active AND u.active AND c.active AND c.id=s.client_id AND s.weekday=extract(dow FROM p_day)::integer
 AND((s.shift='MANHA' AND tm>=time '03:00')OR(s.shift='TARDE' AND tm>=time '12:01')OR(s.shift='NOITE' AND tm>=time '17:01'))
 ON CONFLICT(schedule_id,service_date) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT;RETURN n;
END$$;
REVOKE ALL ON FUNCTION private.generate_laundry_collection_routes_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.finish_laundry_day_at(p_day date,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d_review integer:=0;c_review integer:=0;d_closed integer:=0;c_closed integer:=0;x record;
 old_context text:=current_setting('sgq.collection_lifecycle',true);
BEGIN
 IF auth.uid() IS NOT NULL OR coalesce(current_setting('role',true),'none') NOT IN('none','postgres','service_role')
 OR p_day IS DISTINCT FROM(p_at AT TIME ZONE 'America/Sao_Paulo')::date OR(p_at AT TIME ZONE 'America/Sao_Paulo')::time<time '23:59' THEN
 RETURN jsonb_build_object('deliveries_closed',0,'deliveries_review',0,'collections_closed',0,'collections_review',0);END IF;
 d_closed:=private.close_pending_laundry_deliveries_at(p_day,p_at);
 FOR x IN SELECT id FROM public.laundry_deliveries WHERE service_date=p_day AND status='EM_ATENDIMENTO' ORDER BY id FOR UPDATE LOOP
  IF private.enqueue_laundry_route_review('entrega',x.id,'Atendimento não finalizado',p_at) THEN d_review:=d_review+1;END IF;
 END LOOP;
 FOR x IN SELECT r.id,r.status,EXISTS(SELECT 1 FROM public.laundry_collection_bags_v2 b WHERE b.run_id=r.id) AS has_bags
  FROM public.laundry_collection_runs_v2 r WHERE r.service_date=p_day AND r.status IN('PENDENTE','EM_COLETA') ORDER BY r.id FOR UPDATE LOOP
  IF x.status='EM_COLETA' OR x.has_bags THEN
   IF private.enqueue_laundry_route_review('coleta',x.id,CASE WHEN x.status='EM_COLETA' THEN 'Coleta não finalizada' ELSE 'Coleta com pesagens sem finalização' END,p_at) THEN c_review:=c_review+1;END IF;
  ELSE
   PERFORM set_config('sgq.collection_lifecycle','end_of_day',true);
   UPDATE public.laundry_collection_runs_v2 SET status='NAO_REALIZADA',closure_reason='Encerrada automaticamente - sem lançamento',closed_at=p_at,closed_by=NULL,closure_source='automatico',updated_at=clock_timestamp() WHERE id=x.id;
   c_closed:=c_closed+1;
   PERFORM set_config('sgq.collection_lifecycle',coalesce(old_context,''),true);
  END IF;
 END LOOP;
 RETURN jsonb_build_object('deliveries_closed',d_closed,'deliveries_review',d_review,'collections_closed',c_closed,'collections_review',c_review);
END$$;
REVOKE ALL ON FUNCTION private.finish_laundry_day_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.sync_laundry_delivery_windows_at(p_service_date date,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d jsonb;c integer;closed jsonb;
BEGIN
 IF p_service_date IS NULL OR p_at IS NULL THEN RAISE EXCEPTION 'Data e instante obrigatórios';END IF;
 IF p_service_date IS DISTINCT FROM(p_at AT TIME ZONE 'America/Sao_Paulo')::date THEN
 RETURN jsonb_build_object('generated',0,'expired',0,'collections_generated',0,'service_date',p_service_date);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.routes-day/'||p_service_date::text,0));
 d:=private.generate_laundry_delivery_routes_at(p_service_date,p_at);
 c:=private.generate_laundry_collection_routes_at(p_service_date,p_at);
 closed:=private.finish_laundry_day_at(p_service_date,p_at);
 RETURN d||closed||jsonb_build_object('collections_generated',c,'expired',(closed->>'deliveries_closed')::integer);
END$$;
REVOKE ALL ON FUNCTION private.sync_laundry_delivery_windows_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
