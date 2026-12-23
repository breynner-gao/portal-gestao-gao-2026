-- Executar SOMENTE nos esquemas privados descartáveis da homologação.
BEGIN;
DO $test$
DECLARE i jsonb;w jsonb;e jsonb;r record;b jsonb;v numeric;n integer;
BEGIN
 IF (pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Teste fora da homologação';END IF;
 SELECT input INTO i FROM sgq_f1_test_private.sgq_release_runs WHERE state='applied';
 IF i IS NULL THEN RAISE EXCEPTION 'Candidato não aplicado no ensaio';END IF;
 IF (SELECT count(*) FROM sgq_f1_test_app.laundry_delivery_schedules WHERE timing_pending)<>22 THEN RAISE EXCEPTION '22 entregas pendentes';END IF;
 IF (SELECT count(*) FROM sgq_f1_test_app.laundry_collection_schedules_v2 WHERE timing_pending)<>63 THEN RAISE EXCEPTION '63 coletas pendentes';END IF;
 FOR w IN SELECT value FROM jsonb_array_elements(i->'windows') LOOP
  IF w->>'kind'='entrega' THEN SELECT to_jsonb(s) INTO b FROM sgq_f1_test_app.laundry_delivery_schedules s WHERE id=(w->>'id')::uuid;
  ELSE SELECT to_jsonb(s) INTO b FROM sgq_f1_test_app.laundry_collection_schedules_v2 s WHERE id=(w->>'id')::uuid;END IF;
  IF EXISTS(SELECT 1 FROM jsonb_each(w->'before') x WHERE x.key IN ('scheduled_time','window_end','scheduled_start','scheduled_end','active','shift','weekday') AND b->x.key IS DISTINCT FROM x.value) THEN RAISE EXCEPTION 'Horário alterado';END IF;
 END LOOP;
 FOR w IN SELECT value FROM jsonb_array_elements(i->'weeks') LOOP
  SELECT * INTO r FROM sgq_f1_test_app.chemical_week_metrics WHERE week_id=(w->>'id')::uuid;
  IF r.kg_crm<>(w#>>'{metrics,kg_crm}')::numeric*1000 OR r.total_cost<>(w#>>'{metrics,total_cost}')::numeric OR abs(r.crm_cost_per_kg-r.total_cost/r.kg_crm)>0.00000001 THEN RAISE EXCEPTION 'CRM/custo incoerente';END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(w->'equipment') LOOP
   SELECT processed_kg INTO v FROM sgq_f1_test_app.chemical_equipment_metrics WHERE id=(e->>'id')::uuid;
   IF v<>(e->>'processed_kg')::numeric*1000 THEN RAISE EXCEPTION 'Equipamento não convertido';END IF;
  END LOOP;
 END LOOP;
 IF EXISTS(SELECT 1 FROM sgq_f1_test_app.chemical_weeks WHERE id=(i->>'expected_legacy_week_id')::uuid AND (deleted_at IS NULL OR status='active')) THEN RAISE EXCEPTION 'S45 duplicada ativa';END IF;
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.audit_events WHERE entity='semana' AND reason='duplicidade da S45 ISO') THEN RAISE EXCEPTION 'Auditoria S45 ausente';END IF;
 SELECT count(*) INTO n FROM sgq_f1_test_app.audit_events WHERE entity IN ('laundry_delivery_schedules','laundry_collection_schedules_v2') AND before_data->'timing_pending'='false'::jsonb AND after_data->'timing_pending'='true'::jsonb AND created_at>=(SELECT applied_at FROM sgq_f1_test_private.sgq_release_runs WHERE state='applied');
 IF n<>85 THEN RAISE EXCEPTION 'Auditoria de 85 pendências: %',n;END IF;
 IF has_table_privilege('anon','sgq_f1_test_app.laundry_clients','SELECT') THEN RAISE EXCEPTION 'Consulta sem autenticação permitida';END IF;
 -- Alterar o custo não reconverte os kg já normalizados.
 SELECT week_id,kg_crm INTO r FROM sgq_f1_test_app.chemical_week_metrics WHERE week_id=(i#>>'{weeks,0,id}')::uuid;
 UPDATE sgq_f1_test_app.chemical_week_metrics SET total_cost=total_cost+1 WHERE week_id=r.week_id;
 IF (SELECT kg_crm FROM sgq_f1_test_app.chemical_week_metrics WHERE week_id=r.week_id)<>r.kg_crm THEN RAISE EXCEPTION 'Conversão repetida';END IF;
END $test$;
SELECT '85 pendências, horários preservados, oito CRM e 16 pesos convertidos, custos preservados, S45 auditada, anônimo bloqueado, conversão única' AS resultado;
ROLLBACK;
