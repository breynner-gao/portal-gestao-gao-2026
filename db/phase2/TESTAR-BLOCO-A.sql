BEGIN;
SET LOCAL statement_timeout='60s';
CREATE TEMP TABLE phase2_test_routes(k text PRIMARY KEY,id uuid,at timestamptz) ON COMMIT DROP;
DO $$
DECLARE day date;out jsonb;d1 uuid;d2 uuid;c1 uuid;c2 uuid;c3 uuid;old_d uuid;sch uuid;client uuid;sector uuid;prev_count bigint;after_count bigint;weight numeric;start_at timestamptz;
BEGIN
 SELECT v::date INTO day FROM generate_series(date '2040-01-01',date '2040-01-07',interval '1 day')v
 WHERE EXISTS(SELECT 1 FROM public.laundry_delivery_schedules WHERE active AND shift='MANHA' AND weekday=extract(dow FROM v)::int)
 AND EXISTS(SELECT 1 FROM public.laundry_collection_schedules_v2 WHERE active AND shift='MANHA' AND weekday=extract(dow FROM v)::int) LIMIT 1;
 IF day IS NULL THEN RAISE EXCEPTION 'Sem programação para teste';END IF;
 INSERT INTO phase2_test_routes(k,at)VALUES('day',day::timestamp AT TIME ZONE 'America/Sao_Paulo');
 out:=private.sync_laundry_delivery_windows_at(day,(day+time '02:59') AT TIME ZONE 'America/Sao_Paulo');
 IF(out->>'generated')::int<>0 OR(out->>'collections_generated')::int<>0 THEN RAISE EXCEPTION 'Gerou antes do turno';END IF;
 out:=private.sync_laundry_delivery_windows_at(day,(day+time '03:00') AT TIME ZONE 'America/Sao_Paulo');
 IF(out->>'generated')::int<2 OR(out->>'collections_generated')::int<3 THEN RAISE EXCEPTION 'Geração automática incompleta: %',out;END IF;
 SELECT id INTO d1 FROM public.laundry_deliveries WHERE service_date=day ORDER BY id LIMIT 1;
 SELECT id INTO d2 FROM public.laundry_deliveries WHERE service_date=day AND id<>d1 ORDER BY id LIMIT 1;
 SELECT id INTO c1 FROM public.laundry_collection_runs_v2 WHERE service_date=day ORDER BY id LIMIT 1;
 SELECT id INTO c2 FROM public.laundry_collection_runs_v2 WHERE service_date=day AND id<>c1 AND timing_pending ORDER BY id LIMIT 1;
 IF c2 IS NULL THEN SELECT id INTO c2 FROM public.laundry_collection_runs_v2 WHERE service_date=day AND id<>c1 ORDER BY id LIMIT 1;END IF;
 SELECT id INTO c3 FROM public.laundry_collection_runs_v2 WHERE service_date=day AND id NOT IN(c1,c2) ORDER BY id LIMIT 1;
 start_at:=(day+time '04:00') AT TIME ZONE 'America/Sao_Paulo';
 UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO',started_at=start_at WHERE id=d1;
 UPDATE public.laundry_collection_runs_v2 SET status='EM_COLETA',started_at=start_at WHERE id=c1;
 INSERT INTO public.laundry_collection_bags_v2(run_id,client_id,sector_id,bag_number,weight_kg)
 SELECT id,client_id,sector_id,1,12.345 FROM public.laundry_collection_runs_v2 WHERE id=c1;
 INSERT INTO public.laundry_collection_bags_v2(run_id,client_id,sector_id,bag_number,weight_kg)
 SELECT id,client_id,sector_id,1,4.321 FROM public.laundry_collection_runs_v2 WHERE id=c3;
 SELECT schedule_id,sector_id INTO sch,sector FROM public.laundry_deliveries WHERE id=d1;
 INSERT INTO public.laundry_deliveries(schedule_id,sector_id,service_date,scheduled_at,status)
 VALUES(sch,sector,day-1,(day-1+time '07:00') AT TIME ZONE 'America/Sao_Paulo','PENDENTE') RETURNING id INTO old_d;
 out:=private.sync_laundry_delivery_windows_at(day,(day+time '23:58:59') AT TIME ZONE 'America/Sao_Paulo');
 IF(SELECT status FROM public.laundry_deliveries WHERE id=d1)<>'EM_ATENDIMENTO'
 OR(SELECT status FROM public.laundry_deliveries WHERE id=d2)<>'PENDENTE'
 OR(SELECT status FROM public.laundry_collection_runs_v2 WHERE id=c1)<>'EM_COLETA'
 OR(SELECT status FROM public.laundry_collection_runs_v2 WHERE id=c2)<>'PENDENTE' THEN RAISE EXCEPTION 'Encerrou antes de 23:59';END IF;
 out:=private.sync_laundry_delivery_windows_at(day,(day+time '23:59') AT TIME ZONE 'America/Sao_Paulo');
 IF(SELECT status FROM public.laundry_deliveries WHERE id=d1)<>'PENDENTE_REVISAO'
 OR(SELECT status FROM public.laundry_deliveries WHERE id=d2)<>'NAO_REALIZADA'
 OR(SELECT status FROM public.laundry_collection_runs_v2 WHERE id=c1)<>'PENDENTE_REVISAO'
 OR(SELECT status FROM public.laundry_collection_runs_v2 WHERE id=c2)<>'NAO_REALIZADA'
 OR(SELECT status FROM public.laundry_collection_runs_v2 WHERE id=c3)<>'PENDENTE_REVISAO' THEN RAISE EXCEPTION 'Fechamento/revisão incorreto: %',out;END IF;
 IF(SELECT status FROM public.laundry_deliveries WHERE id=old_d)<>'PENDENTE' THEN RAISE EXCEPTION 'Alterou dia histórico';END IF;
 IF(SELECT started_at FROM public.laundry_deliveries WHERE id=d1) IS DISTINCT FROM start_at
 OR(SELECT started_at FROM public.laundry_collection_runs_v2 WHERE id=c1) IS DISTINCT FROM start_at
 OR(SELECT weight_kg FROM public.laundry_collection_bags_v2 WHERE run_id=c1)<>12.345
 OR(SELECT weight_kg FROM public.laundry_collection_bags_v2 WHERE run_id=c3)<>4.321 THEN RAISE EXCEPTION 'Modificou horário ou peso';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.laundry_route_reviews WHERE delivery_id=d1 AND reason='Atendimento não finalizado') THEN RAISE EXCEPTION 'Motivo de revisão ausente';END IF;
 SELECT count(*) INTO prev_count FROM public.laundry_route_reviews;
 out:=private.sync_laundry_delivery_windows_at(day,(day+time '23:59:30') AT TIME ZONE 'America/Sao_Paulo');
 SELECT count(*) INTO after_count FROM public.laundry_route_reviews;
 IF prev_count<>after_count OR(out->>'generated')::int<>0 OR(out->>'collections_generated')::int<>0
 OR(out->>'deliveries_closed')::int<>0 OR(out->>'collections_closed')::int<>0 THEN RAISE EXCEPTION 'Duplicou execução: %',out;END IF;
 INSERT INTO phase2_test_routes(k,id)VALUES('d_review',d1),('d_closed',d2),('c_review',c1),('c_closed',c2),('c_with_bags',c3);
 BEGIN
 UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO' WHERE id=d1;
 RAISE EXCEPTION 'Permitiu contornar revisão';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN
 INSERT INTO public.laundry_collection_bags_v2(run_id,client_id,sector_id,bag_number,weight_kg) SELECT id,client_id,sector_id,2,1 FROM public.laundry_collection_runs_v2 WHERE id=c1;
 RAISE EXCEPTION 'Permitiu pesar durante revisão';
 EXCEPTION WHEN check_violation THEN NULL;END;
END$$;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM auth.users WHERE email='homolog.admin@homolog.gao.test'),true);
DO $$
DECLARE r public.laundry_route_reviews;out jsonb;count_before bigint;count_after bigint;
BEGIN
 SELECT * INTO r FROM public.laundry_route_reviews WHERE delivery_id=(SELECT id FROM phase2_test_routes WHERE k='d_review') AND status='ABERTA';
 IF NOT EXISTS(SELECT 1 FROM public.list_laundry_route_reviews() WHERE review_id=r.id) THEN RAISE EXCEPTION 'Admin não vê revisão';END IF;
 BEGIN
 PERFORM public.resolve_laundry_route_review(r.id,'RETOMAR','',r.requested_at);
 RAISE EXCEPTION 'Aceitou justificativa vazia';
 EXCEPTION WHEN check_violation THEN NULL;END;
 out:=public.resolve_laundry_route_review(r.id,'RETOMAR','Retomada para conferir o atendimento',r.requested_at);
 IF out->>'status'<>'EM_ATENDIMENTO' THEN RAISE EXCEPTION 'Não retomou situação original';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.audit_events WHERE entity='laundry_route_reviews' AND entity_id=r.id::text AND actor_profile_id=auth.uid() AND reason='Retomada para conferir o atendimento') THEN RAISE EXCEPTION 'Auditoria sem supervisor';END IF;
 BEGIN
 PERFORM public.resolve_laundry_route_review(r.id,'RETOMAR','Duplicada',r.requested_at);
 RAISE EXCEPTION 'Aceitou decisão repetida';
 EXCEPTION WHEN serialization_failure THEN NULL;END;
 SELECT * INTO r FROM public.laundry_route_reviews WHERE collection_id=(SELECT id FROM phase2_test_routes WHERE k='c_review') AND status='ABERTA';
 BEGIN
 PERFORM public.resolve_laundry_route_review(r.id,'NAO_REALIZADA','Há pesagens',r.requested_at);
 RAISE EXCEPTION 'Ignorou pesos ao encerrar';
 EXCEPTION WHEN check_violation THEN NULL;END;
 out:=public.resolve_laundry_route_review(r.id,'RETOMAR','Conferir pesagens e finalizar',r.requested_at);
 IF out->>'status'<>'EM_COLETA' THEN RAISE EXCEPTION 'Não retomou coleta';END IF;
END$$;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM auth.users WHERE email='homolog.entregador@homolog.gao.test'),true);
DO $$DECLARE r public.laundry_route_reviews;
BEGIN
 IF EXISTS(SELECT 1 FROM public.list_laundry_route_reviews()) THEN RAISE EXCEPTION 'Operador acessou fila do supervisor';END IF;
 SELECT * INTO r FROM public.laundry_route_reviews WHERE collection_id=(SELECT id FROM phase2_test_routes WHERE k='c_with_bags') AND status='ABERTA';
 BEGIN
 PERFORM public.resolve_laundry_route_review(r.id,'RETOMAR','Sem permissão',r.requested_at);
 RAISE EXCEPTION 'Operador resolveu revisão';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END$$;
ROLLBACK;
SELECT 'OK: geração sem abrir tela, 23:59, revisão, idempotência, histórico, pesos, horários e permissão' as result;
