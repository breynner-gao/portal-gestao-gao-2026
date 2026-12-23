BEGIN;
DO $test$
DECLARE admin_id uuid;manager_id uuid;sid uuid;role_id uuid;stamp timestamptz;history jsonb;
BEGIN
 IF (pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Teste fora da homologação';END IF;
 SELECT m.profile_id INTO admin_id FROM sgq_f1_test_app.memberships m JOIN sgq_f1_test_app.access_roles r ON r.id=m.access_role_id WHERE m.active AND r.name='Administrador Geral' LIMIT 1;
 SELECT m.profile_id INTO manager_id FROM sgq_f1_test_app.memberships m JOIN sgq_f1_test_app.access_roles r ON r.id=m.access_role_id WHERE m.active AND r.name='Gestor' LIMIT 1;
 SELECT id,updated_at INTO sid,stamp FROM sgq_f1_test_app.laundry_delivery_schedules WHERE timing_pending LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 IF NOT sgq_f1_test_private.can_edit_laundry_windows(true) THEN RAISE EXCEPTION 'Admin negado';END IF;
 BEGIN
  PERFORM sgq_f1_test_app.save_laundry_schedule_window(sid,'entrega','08:00',NULL,'MANHA',true,stamp);
  RAISE EXCEPTION 'Fim nulo permitido';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM sgq_f1_test_app.save_laundry_schedule_window(sid,'entrega','08:00','08:00','MANHA',true,stamp);
  RAISE EXCEPTION 'Fim igual permitido';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM sgq_f1_test_app.save_laundry_schedule_window(sid,'entrega','17:00','18:00','TARDE',true,stamp);
  RAISE EXCEPTION 'Turno inválido permitido';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 PERFORM sgq_f1_test_app.save_laundry_schedule_window(sid,'entrega','08:00','09:00','MANHA',true,stamp);
 IF NOT EXISTS(SELECT 1 FROM sgq_f1_test_app.audit_events WHERE actor_profile_id=admin_id AND entity_id=sid::text AND before_data->'timing_pending'='true'::jsonb AND after_data->'timing_pending'='false'::jsonb) THEN RAISE EXCEPTION 'Usuário/antes/depois não auditados';END IF;
 IF EXISTS(SELECT 1 FROM sgq_f1_test_app.laundry_deliveries WHERE schedule_id=sid AND service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND timing_pending) THEN RAISE EXCEPTION 'Flag atual não propagada';END IF;
 PERFORM set_config('request.jwt.claim.sub',manager_id::text,true);
 IF sgq_f1_test_private.can_edit_laundry_windows(false) THEN RAISE EXCEPTION 'Gestor pode editar';END IF;
 BEGIN
  PERFORM sgq_f1_test_app.get_laundry_schedule_windows();RAISE EXCEPTION 'Gestor entrou na edição';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 SELECT id INTO role_id FROM sgq_f1_test_app.access_roles WHERE name='Logística/Rouparia';
 UPDATE sgq_f1_test_app.memberships SET access_role_id=role_id WHERE profile_id=manager_id;
 IF NOT sgq_f1_test_private.can_edit_laundry_windows(false) OR sgq_f1_test_private.can_edit_laundry_windows(true) THEN RAISE EXCEPTION 'Papel Logística incorreto';END IF;
 PERFORM sgq_f1_test_app.get_laundry_schedule_windows();
END $test$;
SELECT 'Janelas: fim obrigatório, fim maior, turno, Admin/Logística, Gestor negado, auditoria do usuário e propagação das pendências' AS resultado;
ROLLBACK;
