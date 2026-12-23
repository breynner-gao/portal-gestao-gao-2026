-- No job is created or scheduled by this file. The existing cron entry is preserved.
CREATE OR REPLACE FUNCTION private.sync_laundry_delivery_windows_at(p_service_date date,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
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
 expired:=private.close_pending_laundry_deliveries_at(p_service_date,p_at);
 RETURN jsonb_build_object('generated',generated,'expired',expired,'service_date',p_service_date,'local_time',p_at AT TIME ZONE 'America/Sao_Paulo','at',p_at);
END $body$;
REVOKE ALL ON FUNCTION private.sync_laundry_delivery_windows_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.sync_laundry_delivery_windows(p_service_date date DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo'))::date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT private.can_edit_laundry_windows(true) THEN RAISE EXCEPTION 'Somente administração pode solicitar sincronização.' USING ERRCODE='42501';END IF;
 RETURN private.sync_laundry_delivery_windows_at(p_service_date,now());
END $body$;
REVOKE ALL ON FUNCTION public.sync_laundry_delivery_windows(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_laundry_delivery_windows(date) TO service_role;
