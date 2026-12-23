-- Transação de teste descartável. Não usa nem altera a agenda cron real.
BEGIN;
DO $test$
DECLARE pending_id uuid;sector uuid;day date;s1 uuid:=gen_random_uuid();s2 uuid:=gen_random_uuid();s3 uuid:=gen_random_uuid();s4 uuid:=gen_random_uuid();prod uuid;result jsonb;n integer;items_before integer;
BEGIN
 IF (pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Teste fora da homologação';END IF;
 SELECT id,sector_id,date '2030-01-06'+weekday INTO pending_id,sector,day FROM sgq_f1_test_app.laundry_delivery_schedules WHERE timing_pending AND shift='MANHA' LIMIT 1;
 UPDATE sgq_f1_test_app.laundry_delivery_schedules SET active=false;
 UPDATE sgq_f1_test_app.laundry_delivery_schedules SET active=true WHERE id=pending_id;
 INSERT INTO sgq_f1_test_app.laundry_delivery_schedules(id,sector_id,weekday,shift,scheduled_time,window_end) VALUES
 (s1,sector,extract(dow from day),'MANHA','08:00','09:00'),(s2,sector,extract(dow from day),'MANHA','08:00','09:00'),
 (s3,sector,extract(dow from day),'TARDE','13:00','14:00'),(s4,sector,extract(dow from day),'NOITE','18:00','19:00');
 SELECT id INTO prod FROM sgq_f1_test_app.laundry_products LIMIT 1;
 INSERT INTO sgq_f1_test_app.laundry_delivery_schedule_items(schedule_id,product_id,quantity) VALUES(s1,prod,5);
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '02:59') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>0 THEN RAISE EXCEPTION 'Gerou antes das 03';END IF;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '03:00') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>3 THEN RAISE EXCEPTION 'Não abriu manhã/pendente: %',result;END IF;
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.laundry_deliveries WHERE schedule_id=s1 AND service_date=day AND scheduled_at=(day+time '08:00') AT TIME ZONE 'America/Sao_Paulo') THEN RAISE EXCEPTION 'Fuso incorreto';END IF;
 UPDATE sgq_f1_test_app.laundry_deliveries SET status='EM_ATENDIMENTO' WHERE schedule_id=s2 AND service_date=day;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '08:30') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'expired')::integer<>0 THEN RAISE EXCEPTION 'Expirou antes do fim real';END IF;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '09:01') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'expired')::integer<>1 THEN RAISE EXCEPTION 'Não expirou no fim real';END IF;
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.laundry_deliveries WHERE schedule_id=s1 AND service_date=day AND status='NAO_ENTREGUE' AND completed_at IS NULL) THEN RAISE EXCEPTION 'Conclusão fictícia';END IF;
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.laundry_deliveries WHERE schedule_id=s2 AND service_date=day AND status='EM_ATENDIMENTO') THEN RAISE EXCEPTION 'Encerrou atendimento aberto';END IF;
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.laundry_deliveries WHERE schedule_id=pending_id AND service_date=day AND timing_pending AND status='PENDENTE') THEN RAISE EXCEPTION 'Expirou pendente';END IF;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '12:01') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>1 THEN RAISE EXCEPTION 'Não abriu tarde';END IF;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '17:01') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>1 THEN RAISE EXCEPTION 'Não abriu noite';END IF;
 SELECT count(*) INTO items_before FROM sgq_f1_test_app.laundry_delivery_items;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day,(day+time '17:02') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>0 OR items_before<>(SELECT count(*) FROM sgq_f1_test_app.laundry_delivery_items) THEN RAISE EXCEPTION 'Reexecução duplicou rota/item';END IF;
 BEGIN
  INSERT INTO sgq_f1_test_app.laundry_deliveries(schedule_id,sector_id,service_date) VALUES(s1,sector,day);
  RAISE EXCEPTION 'Duplicidade não bloqueada';
 EXCEPTION WHEN unique_violation THEN NULL;END;
 result:=sgq_f1_test_private.sync_laundry_delivery_windows_at(day+1,(day+time '17:02') AT TIME ZONE 'America/Sao_Paulo');
 IF (result->>'generated')::integer<>0 THEN RAISE EXCEPTION 'Gerou dia futuro';END IF;
END $test$;
SELECT 'Rotina: turnos, fuso, fim real, sem conclusão fictícia, pendentes e atendimentos preservados, reexecução e duplicidade' AS resultado;
ROLLBACK;
