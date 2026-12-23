-- Restore affected fields only. Keep new operational rows and all audit events.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $rollback$
DECLARE i jsonb:=current_setting('sgq.phase1.input',true)::jsonb;r uuid:=(i->>'run_id')::uuid;x record;actual jsonb;after_acl text;assignments text;column_name text;retain_status_check boolean;
BEGIN
 IF (pg_control_system()).system_identifier::text<>'__system_id__' THEN RAISE EXCEPTION 'Banco incorreto: reversão recusada';END IF;
 IF '__app__'='public' AND NOT coalesce((i->>'rollback_authorized')::boolean,false) THEN RAISE EXCEPTION 'Reversão de produção não autorizada';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.phase1.release',0));
 IF NOT EXISTS(SELECT 1 FROM __priv__.sgq_release_runs WHERE run_id=r AND state='applied') THEN RAISE EXCEPTION 'Release não está aplicado: reversão recusada';END IF;
 -- Validate everything before restoring the first value. Unrelated fields are intentionally preserved.
 FOR x IN SELECT * FROM __priv__.sgq_release_rows WHERE run_id=r LOOP
  EXECUTE format('SELECT to_jsonb(t) FROM __app__.%I t WHERE %I=$1 FOR UPDATE',x.table_name,x.key_column) INTO actual USING x.row_key;
  IF actual IS NULL OR EXISTS(SELECT 1 FROM unnest(x.columns_to_restore) c WHERE actual->c IS DISTINCT FROM x.after_data->c) THEN RAISE EXCEPTION 'Campo alterado após o release em %/%: conciliar antes da reversão',x.table_name,x.row_key USING ERRCODE='40001';END IF;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind IN ('function','new_function') LOOP
  IF to_regprocedure(x.object_name) IS NULL OR pg_get_functiondef(to_regprocedure(x.object_name)) IS DISTINCT FROM x.after_definition THEN RAISE EXCEPTION 'Função alterada após o release: %',x.object_name USING ERRCODE='40001';END IF;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind IN ('function_acl','new_function','relation_acl') LOOP
  IF x.kind='relation_acl' THEN SELECT relacl::text INTO after_acl FROM pg_class WHERE oid=to_regclass(x.object_name);ELSE SELECT proacl::text INTO after_acl FROM pg_proc WHERE oid=to_regprocedure(x.object_name);END IF;
  IF after_acl IS DISTINCT FROM x.after_acl THEN RAISE EXCEPTION 'Permissão alterada após o release: %',x.object_name USING ERRCODE='40001';END IF;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='new_trigger' LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE pg_get_triggerdef(t.oid)=x.after_definition) THEN RAISE EXCEPTION 'Gatilho alterado após o release: %',x.object_name USING ERRCODE='40001';END IF;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='new_trigger' LOOP EXECUTE x.restore_sql;END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_rows WHERE run_id=r ORDER BY table_name,row_key LOOP
  SELECT string_agg(format('%I=(jsonb_populate_record(NULL::__app__.%I,$1)).%I',c,x.table_name,c),',') INTO assignments FROM unnest(x.columns_to_restore) c;
  EXECUTE format('UPDATE __app__.%I SET %s WHERE %I=$2',x.table_name,assignments,x.key_column) USING x.before_data,x.row_key;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='function' LOOP EXECUTE x.restore_sql;END LOOP;
 -- Remove API wrappers before private dependencies. No CASCADE is used.
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='new_function' ORDER BY CASE WHEN object_name LIKE '__app__.%' THEN 0 ELSE 1 END,object_name LOOP EXECUTE x.restore_sql;END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind IN ('function_acl','relation_acl') LOOP EXECUTE x.restore_sql;END LOOP;
 SELECT EXISTS(SELECT 1 FROM __app__.laundry_deliveries WHERE status='NAO_ENTREGUE') INTO retain_status_check;
 IF NOT retain_status_check THEN FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='constraint' LOOP EXECUTE x.restore_sql;END LOOP;END IF;
 UPDATE __priv__.sgq_release_runs SET state='rolled_back',rolled_back_at=now() WHERE run_id=r;
 INSERT INTO __app__.audit_events(organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES('00000000-0000-0000-0000-000000000001','administracao','release',r::text,'reverter',jsonb_build_object('state','applied'),jsonb_build_object('state','rolled_back','retained_additive_status_check',retain_status_check),'Reversão controlada; novos lançamentos e auditoria preservados; execução por '||session_user,'portal');
END $rollback$;
