-- No job is created or scheduled by this file. The existing cron entry is preserved.
CREATE OR REPLACE FUNCTION __priv__.sync_laundry_delivery_windows_at(p_service_date date,p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
DECLARE s record;d_id uuid;generated integer:=0;expired integer:=0;local_date date:=(p_at AT TIME ZONE 'America/Sao_Paulo')::date;local_time time:=(p_at AT TIME ZONE 'America/Sao_Paulo')::time;
BEGIN
 IF p_service_date IS NULL OR p_at IS NULL THEN RAISE EXCEPTION 'Data e instante obrigatórios';END IF;
 IF p_service_date>local_date THEN RETURN jsonb_build_object('generated',0,'expired',0,'service_date',p_service_date);END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.delivery-day/'||p_service_date::text,0));
 FOR s IN SELECT * FROM __app__.laundry_delivery_schedules WHERE active AND weekday=extract(dow FROM p_service_date)::integer
 AND (p_service_date<local_date OR (shift='MANHA' AND local_time>=time '03:00') OR (shift='TARDE' AND local_time>=time '12:01') OR (shift='NOITE' AND local_time>=time '17:01')) ORDER BY id LOOP
  -- Same key used by the duplicate-prevention trigger. Lock before looking up the row.
  PERFORM pg_advisory_xact_lock(hashtextextended(s.id::text||'/'||p_service_date::text,0));
  SELECT id INTO d_id FROM __app__.laundry_deliveries WHERE schedule_id=s.id AND service_date=p_service_date ORDER BY created_at,id LIMIT 1;
  IF d_id IS NULL THEN
   INSERT INTO __app__.laundry_deliveries(schedule_id,sector_id,service_date,scheduled_at,status,timing_pending)
   VALUES(s.id,s.sector_id,p_service_date,(p_service_date+s.scheduled_time) AT TIME ZONE 'America/Sao_Paulo','PENDENTE',s.timing_pending) RETURNING id INTO d_id;
   INSERT INTO __app__.laundry_delivery_items(delivery_id,product_id,planned_quantity,delivered_quantity)
   SELECT d_id,product_id,quantity,0 FROM __app__.laundry_delivery_schedule_items WHERE schedule_id=s.id;
   generated:=generated+1;
  END IF;
 END LOOP;
 -- Do not fabricate a completion timestamp, expire unresolved windows, or close a running delivery.
 UPDATE __app__.laundry_deliveries d SET status='NAO_ENTREGUE',updated_at=p_at
 FROM __app__.laundry_delivery_schedules schedule
 WHERE d.schedule_id=schedule.id AND d.service_date=p_service_date AND d.status='PENDENTE'
 AND NOT d.timing_pending AND NOT schedule.timing_pending AND schedule.window_end IS NOT NULL AND schedule.window_end>schedule.scheduled_time
 AND ((p_service_date+schedule.window_end) AT TIME ZONE 'America/Sao_Paulo')<p_at;
 GET DIAGNOSTICS expired=ROW_COUNT;
 RETURN jsonb_build_object('generated',generated,'expired',expired,'service_date',p_service_date,'local_time',p_at AT TIME ZONE 'America/Sao_Paulo','at',p_at);
END $body$;
REVOKE ALL ON FUNCTION __priv__.sync_laundry_delivery_windows_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __app__.sync_laundry_delivery_windows(p_service_date date DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo'))::date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $body$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT __priv__.can_edit_laundry_windows(true) THEN RAISE EXCEPTION 'Somente administração pode solicitar sincronização.' USING ERRCODE='42501';END IF;
 RETURN __priv__.sync_laundry_delivery_windows_at(p_service_date,now());
END $body$;
REVOKE ALL ON FUNCTION __app__.sync_laundry_delivery_windows(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION __app__.sync_laundry_delivery_windows(date) TO service_role;
