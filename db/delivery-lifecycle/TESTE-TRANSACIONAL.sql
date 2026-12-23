-- Run ONLY in homologation. All operational changes in this acceptance test roll back.
BEGIN;
CREATE TEMP TABLE lifecycle_before ON COMMIT DROP AS
 SELECT id,to_jsonb(d) snapshot FROM public.laundry_deliveries d WHERE service_date BETWEEN '2026-12-19' AND '2026-12-22';
CREATE TEMP TABLE lifecycle_case ON COMMIT DROP AS
 SELECT id,updated_at FROM public.laundry_deliveries WHERE service_date=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND status='PENDENTE' AND NOT timing_pending ORDER BY scheduled_at,id LIMIT 3;
GRANT SELECT,UPDATE ON lifecycle_case TO authenticated;
DO $$DECLARE result jsonb;v_day date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF (SELECT count(*) FROM lifecycle_case)<>3 THEN RAISE EXCEPTION 'Three open fixtures required';END IF;
 result:=private.sync_laundry_delivery_windows_at(v_day,(v_day+time '15:09') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'expired')::int<>0 OR EXISTS(SELECT 1 FROM public.laundry_deliveries d JOIN lifecycle_case c USING(id) WHERE d.status<>'PENDENTE') THEN RAISE EXCEPTION 'Window end prematurely closed a route';END IF;
 result:=private.sync_laundry_delivery_windows_at(v_day,(v_day+time '23:58:59') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'expired')::int<>0 THEN RAISE EXCEPTION 'Closed before 23:59';END IF;
END $$;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM public.profiles WHERE username='homolog.cliente'),true);
SET LOCAL ROLE authenticated;
DO $$BEGIN
 BEGIN PERFORM public.mark_laundry_delivery_not_delivered((SELECT min(id::text)::uuid FROM lifecycle_case),'Acesso não autorizado',(SELECT min(updated_at) FROM lifecycle_case));RAISE EXCEPTION 'Client role unexpectedly changed delivery';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM public.profiles WHERE username='homolog.entregador'),true);
SET LOCAL ROLE authenticated;
DO $$DECLARE chosen uuid;stamp timestamptz;
BEGIN
 SELECT id,updated_at INTO chosen,stamp FROM public.laundry_deliveries WHERE id=(SELECT min(id::text)::uuid FROM lifecycle_case);
 IF chosen IS NULL THEN RAISE EXCEPTION 'Entregador cannot see test route through existing RLS';END IF;
 BEGIN PERFORM public.mark_laundry_delivery_not_delivered(chosen,'   ',stamp);RAISE EXCEPTION 'Empty reason accepted';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN PERFORM public.mark_laundry_delivery_not_delivered(chosen,'Teste transacional',stamp-interval '1 second');RAISE EXCEPTION 'Stale update accepted';EXCEPTION WHEN serialization_failure THEN NULL;END;
 PERFORM public.mark_laundry_delivery_not_delivered(chosen,'Teste transacional - setor não recebeu',stamp);
 BEGIN UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO' WHERE id=chosen;RAISE EXCEPTION 'Terminal route was reopened';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE public.laundry_delivery_items SET delivered_quantity=delivered_quantity WHERE delivery_id=chosen;RAISE EXCEPTION 'Closed quantities could be changed or fixture has no items';EXCEPTION WHEN check_violation THEN NULL;END;
 SELECT id INTO chosen FROM lifecycle_case ORDER BY id OFFSET 1 LIMIT 1;
 UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO',started_at=(service_date+time '23:50') AT TIME ZONE 'America/Sao_Paulo' WHERE id=chosen;
 BEGIN UPDATE public.laundry_deliveries SET status='CONCLUIDO',completed_at=(service_date+time '23:55') AT TIME ZONE 'America/Sao_Paulo',receiver_name='Teste transacional' WHERE id=chosen AND status='EM_ATENDIMENTO';RAISE EXCEPTION 'Blank signature accepted';EXCEPTION WHEN check_violation THEN NULL;END;
 UPDATE public.laundry_deliveries SET status='CONCLUIDO',signature_data='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',completed_at=(service_date+time '23:55') AT TIME ZONE 'America/Sao_Paulo',receiver_name='Teste transacional' WHERE id=chosen AND status='EM_ATENDIMENTO';
 IF NOT FOUND THEN RAISE EXCEPTION 'Late route could not be completed';END IF;
 UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO',started_at=now() WHERE id=(SELECT max(id::text)::uuid FROM lifecycle_case);
 IF NOT FOUND THEN RAISE EXCEPTION 'Running route fixture not updated';END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','',true);
DO $$DECLARE v_day date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;n integer;result jsonb;again jsonb;audits bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.audit_events WHERE entity='laundry_deliveries' AND entity_id=(SELECT min(id::text) FROM lifecycle_case) AND actor_profile_id=(SELECT id FROM public.profiles WHERE username='homolog.entregador') AND reason='Teste transacional - setor não recebeu') THEN RAISE EXCEPTION 'Missing manual actor/reason audit';END IF;
 SELECT count(*) INTO n FROM public.laundry_deliveries WHERE service_date=v_day AND status='PENDENTE';
 IF NOT EXISTS(SELECT 1 FROM public.laundry_deliveries WHERE service_date=v_day AND status='PENDENTE' AND timing_pending) THEN RAISE EXCEPTION 'Missing timing_pending fixture';END IF;
 result:=private.sync_laundry_delivery_windows_at(v_day,(v_day+time '23:59') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'expired')::int<>n THEN RAISE EXCEPTION 'Incorrect number of automatic closures';END IF;
 IF EXISTS(SELECT 1 FROM public.laundry_deliveries WHERE service_date=v_day AND status='PENDENTE') THEN RAISE EXCEPTION 'Pending route left open';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.laundry_deliveries WHERE id=(SELECT max(id::text)::uuid FROM lifecycle_case) AND status='EM_ATENDIMENTO') THEN RAISE EXCEPTION 'Running delivery closed';END IF;
 IF EXISTS(SELECT 1 FROM public.laundry_deliveries WHERE service_date=v_day AND status='NAO_REALIZADA' AND (closure_reason IS DISTINCT FROM 'Encerrada automaticamente - sem lançamento' OR closed_by IS NOT NULL OR closure_source IS DISTINCT FROM 'automatico' OR completed_at IS NOT NULL)) THEN RAISE EXCEPTION 'Automatic metadata incorrect';END IF;
 SELECT count(*) INTO audits FROM public.audit_events WHERE entity='laundry_deliveries' AND reason='Encerrada automaticamente - sem lançamento' AND after_data->>'service_date'=v_day::text AND after_data->>'actor_kind'='sistema';
 IF audits<>n THEN RAISE EXCEPTION 'Missing or duplicate automatic audits';END IF;
 again:=private.sync_laundry_delivery_windows_at(v_day,(v_day+time '23:59:30') AT TIME ZONE 'America/Sao_Paulo');
 IF (again->>'expired')::int<>0 OR (again->>'generated')::int<>0 THEN RAISE EXCEPTION 'Not idempotent';END IF;
 PERFORM private.sync_laundry_delivery_windows_at(date '2026-12-21',(v_day+time '23:59') AT TIME ZONE 'America/Sao_Paulo');
 IF EXISTS(SELECT 1 FROM lifecycle_before b FULL JOIN (SELECT id,to_jsonb(d) snapshot FROM public.laundry_deliveries d WHERE service_date BETWEEN '2026-12-19' AND '2026-12-22') a USING(id) WHERE a.snapshot IS DISTINCT FROM b.snapshot) THEN RAISE EXCEPTION 'Historical route changed';END IF;
 IF has_function_privilege('anon','public.mark_laundry_delivery_not_delivered(uuid,text,timestamptz)','EXECUTE') OR has_function_privilege('authenticated','private.sync_laundry_delivery_windows_at(date,timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected function permission';END IF;
END $$;
ROLLBACK;
SELECT 'PASS: actual homolog core; 15:09/23:58 open; 23:59 closes pending including timing_pending; running preserved; reason/actor/audits; stale/blank/reopen denied; idempotence; historical unchanged; test rolled back' result;
