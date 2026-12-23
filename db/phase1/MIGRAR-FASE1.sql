-- Template. Render with scripts/build-phase1-sql.mjs; never execute unresolved identifiers.
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
DO $gate$
DECLARE i jsonb:=current_setting('sgq.phase1.input',true)::jsonb;w jsonb;e jsonb;actual jsonb;expected_system text:='__system_id__';
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('sgq.phase1.release',0));
 IF (pg_control_system()).system_identifier::text<>expected_system THEN RAISE EXCEPTION 'Banco incorreto: migração recusada';END IF;
 IF i IS NULL OR i->>'release_version'<>'fase1-prod-r1' OR (i->>'run_id')::uuid IS NULL THEN RAISE EXCEPTION 'Manifesto ausente ou inválido';END IF;
 IF '__app__'='public' AND (NOT coalesce((i->>'execution_authorized')::boolean,false) OR NOT coalesce((i#>>'{backup,database_verified}')::boolean,false) OR NOT coalesce((i#>>'{backup,files_verified}')::boolean,false) OR NOT coalesce((i#>>'{backup,restore_test_verified}')::boolean,false)) THEN RAISE EXCEPTION 'Execução de produção não autorizada ou backup não verificado';END IF;
 IF '__app__'<>'public' AND ('__app__' NOT LIKE 'sgq_f1_test_%' OR NOT coalesce((i->>'rehearsal')::boolean,false)) THEN RAISE EXCEPTION 'Ensaio fora dos esquemas permitidos';END IF;
 FOR w IN SELECT value FROM jsonb_array_elements(i->'windows') LOOP
  IF w->>'kind'='entrega' THEN SELECT to_jsonb(s) INTO actual FROM __app__.laundry_delivery_schedules s WHERE id=(w->>'id')::uuid;
  ELSE SELECT to_jsonb(s) INTO actual FROM __app__.laundry_collection_schedules_v2 s WHERE id=(w->>'id')::uuid;END IF;
  IF actual IS NULL OR EXISTS(SELECT 1 FROM jsonb_each(w->'before') b WHERE b.key IN ('sector_id','active','weekday','shift','scheduled_time','window_end','scheduled_start','scheduled_end') AND actual->b.key IS DISTINCT FROM b.value) THEN RAISE EXCEPTION 'Janela mudou desde a conferência: %',w->>'id';END IF;
 END LOOP;
 FOR w IN SELECT value FROM jsonb_array_elements(i->'weeks') LOOP
  SELECT to_jsonb(m) INTO actual FROM __app__.chemical_week_metrics m WHERE week_id=(w->>'id')::uuid;
  IF actual IS NULL OR EXISTS(SELECT 1 FROM jsonb_each(w->'metrics') b WHERE b.key IN ('kg_crm','total_cost','tunnel_cost_per_kg','extractor_cost_per_kg','crm_cost_per_kg') AND actual->b.key IS DISTINCT FROM b.value) THEN RAISE EXCEPTION 'Semana mudou desde a conferência: %',w->>'id';END IF;
  FOR e IN SELECT value FROM jsonb_array_elements(w->'equipment') LOOP
   SELECT to_jsonb(x) INTO actual FROM __app__.chemical_equipment_metrics x WHERE id=(e->>'id')::uuid;
   IF actual IS NULL OR actual->'processed_kg' IS DISTINCT FROM e->'processed_kg' OR actual->'calculated_cost' IS DISTINCT FROM e->'calculated_cost' THEN RAISE EXCEPTION 'Peso/custo de equipamento mudou: %',e->>'id';END IF;
  END LOOP;
 END LOOP;
 IF jsonb_array_length(i->'windows')<>85 OR jsonb_array_length(i->'weeks')<>8 THEN RAISE EXCEPTION 'Manifesto não corresponde às 85 janelas e oito semanas aprovadas';END IF;
 IF NOT EXISTS(SELECT 1 FROM __app__.chemical_weeks WHERE id=(i->>'expected_legacy_week_id')::uuid AND deleted_at IS NULL AND sunday='2026-11-01' AND saturday='2026-11-07') THEN RAISE EXCEPTION 'S45 LEGACY mudou desde a conferência';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='__priv__' AND p.proname IN ('can_edit_laundry_windows','validate_laundry_schedule_window','audit_laundry_schedule_change','set_laundry_route_timing_pending','prevent_duplicate_laundry_delivery','normalize_chemical_crm_weight','normalize_chemical_equipment_weight','refresh_chemical_equipment_rates','sync_laundry_delivery_windows_at')) OR (n.nspname='__app__' AND p.proname IN ('get_laundry_schedule_windows','save_laundry_schedule_window','get_chemical_history'))) THEN RAISE EXCEPTION 'Nome definitivo já existe: revisar conflito antes de aplicar';END IF;
END $gate$;

CREATE TABLE IF NOT EXISTS __priv__.sgq_release_runs(run_id uuid PRIMARY KEY,release_version text NOT NULL,state text NOT NULL,input jsonb NOT NULL,applied_at timestamptz,rolled_back_at timestamptz,executor text NOT NULL DEFAULT session_user);
CREATE TABLE IF NOT EXISTS __priv__.sgq_release_rows(run_id uuid NOT NULL REFERENCES __priv__.sgq_release_runs,table_name text NOT NULL,row_key uuid NOT NULL,key_column text NOT NULL,columns_to_restore text[] NOT NULL,before_data jsonb NOT NULL,after_data jsonb,PRIMARY KEY(run_id,table_name,row_key));
CREATE TABLE IF NOT EXISTS __priv__.sgq_release_objects(run_id uuid NOT NULL REFERENCES __priv__.sgq_release_runs,object_name text NOT NULL,kind text NOT NULL,restore_sql text NOT NULL,after_definition text,after_acl text,PRIMARY KEY(run_id,object_name,kind));
ALTER TABLE __priv__.sgq_release_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE __priv__.sgq_release_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE __priv__.sgq_release_objects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON __priv__.sgq_release_runs,__priv__.sgq_release_rows,__priv__.sgq_release_objects FROM PUBLIC,anon,authenticated,service_role;
DO $run$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;r uuid:=(i->>'run_id')::uuid;obj record;gr record;undo text;
BEGIN
 IF EXISTS(SELECT 1 FROM __priv__.sgq_release_runs WHERE release_version=i->>'release_version' AND state='applied') THEN RAISE EXCEPTION 'Fase 1 já aplicada: conversão repetida recusada';END IF;
 INSERT INTO __priv__.sgq_release_runs(run_id,release_version,state,input) VALUES(r,i->>'release_version','applying',i);
 FOR obj IN SELECT p.oid,p.proname,format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)) signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='__app__' LOOP
  undo:=format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role;',obj.oid::regprocedure);
  FOR gr IN SELECT a.*,pg_get_userbyid(a.grantee) grantee_name FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=obj.oid LOOP
   undo:=undo||format('GRANT %s ON FUNCTION %s TO %s%s;',gr.privilege_type,obj.oid::regprocedure,CASE WHEN gr.grantee=0 THEN 'PUBLIC' ELSE quote_ident(gr.grantee_name) END,CASE WHEN gr.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
  END LOOP;
  INSERT INTO __priv__.sgq_release_objects VALUES(r,obj.signature,'function_acl',undo,NULL,NULL);
  IF obj.proname IN ('sync_laundry_delivery_windows','classify_laundry_delivery_sla','laundry_delivery_sla_minutes') THEN
   INSERT INTO __priv__.sgq_release_objects VALUES(r,obj.signature,'function',pg_get_functiondef(obj.oid),NULL,NULL);
  END IF;
 END LOOP;
 FOR obj IN SELECT c.oid,c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='__app__' AND c.relkind IN ('r','v','m','S') LOOP
  undo:=format('REVOKE ALL ON %s %s FROM anon;',CASE WHEN obj.relkind='S' THEN 'SEQUENCE' ELSE 'TABLE' END,obj.oid::regclass);
  FOR gr IN SELECT a.* FROM pg_class c CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a WHERE c.oid=obj.oid AND a.grantee=(SELECT oid FROM pg_roles WHERE rolname='anon') LOOP
   undo:=undo||format('GRANT %s ON %s %s TO anon%s;',gr.privilege_type,CASE WHEN obj.relkind='S' THEN 'SEQUENCE' ELSE 'TABLE' END,obj.oid::regclass,CASE WHEN gr.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
  END LOOP;
  INSERT INTO __priv__.sgq_release_objects VALUES(r,format('%I.%I','__app__',obj.relname),'relation_acl',undo,NULL,NULL);
 END LOOP;
 INSERT INTO __priv__.sgq_release_objects(run_id,object_name,kind,restore_sql)
 SELECT r,'laundry_deliveries_status_check','constraint',format('ALTER TABLE __app__.laundry_deliveries DROP CONSTRAINT laundry_deliveries_status_check; ALTER TABLE __app__.laundry_deliveries ADD CONSTRAINT laundry_deliveries_status_check %s;',pg_get_constraintdef(oid)) FROM pg_constraint WHERE conrelid='__app__.laundry_deliveries'::regclass AND conname='laundry_deliveries_status_check';
END $run$;

ALTER TABLE __app__.chemical_week_metrics ADD COLUMN IF NOT EXISTS crm_input_unit text NOT NULL DEFAULT 'kg' CHECK(crm_input_unit IN ('kg','t')),ADD COLUMN IF NOT EXISTS crm_input_value numeric,ADD COLUMN IF NOT EXISTS crm_centavos_per_kg numeric GENERATED ALWAYS AS (CASE WHEN kg_crm>0 THEN total_cost/kg_crm*100 ELSE NULL END) STORED;
ALTER TABLE __app__.chemical_equipment_metrics ADD COLUMN IF NOT EXISTS weight_input_unit text NOT NULL DEFAULT 'kg' CHECK(weight_input_unit IN ('kg','t')),ADD COLUMN IF NOT EXISTS weight_input_value numeric;
ALTER TABLE __app__.laundry_delivery_schedules ADD COLUMN IF NOT EXISTS timing_pending boolean NOT NULL DEFAULT false,ADD COLUMN IF NOT EXISTS timing_pending_reason text;
ALTER TABLE __app__.laundry_collection_schedules_v2 ADD COLUMN IF NOT EXISTS timing_pending boolean NOT NULL DEFAULT false,ADD COLUMN IF NOT EXISTS timing_pending_reason text;
ALTER TABLE __app__.laundry_deliveries ADD COLUMN IF NOT EXISTS timing_pending boolean NOT NULL DEFAULT false;
ALTER TABLE __app__.laundry_collection_runs_v2 ADD COLUMN IF NOT EXISTS timing_pending boolean NOT NULL DEFAULT false;
-- Existing UI already understands NAO_ENTREGUE. Keep this additive check during rollback if new rows use it.
ALTER TABLE __app__.laundry_deliveries DROP CONSTRAINT laundry_deliveries_status_check;
ALTER TABLE __app__.laundry_deliveries ADD CONSTRAINT laundry_deliveries_status_check CHECK(status IN ('PENDENTE','EM_ATENDIMENTO','CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE'));
CREATE TABLE IF NOT EXISTS __priv__.chemical_history_archive(organization_id uuid PRIMARY KEY,payload jsonb NOT NULL,source text NOT NULL,imported_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE __priv__.chemical_history_archive ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON __priv__.chemical_history_archive FROM PUBLIC,anon,authenticated,service_role;

-- Capture only changed fields; later operational status changes must not be overwritten by rollback.
DO $capture$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;r uuid:=(i->>'run_id')::uuid;
BEGIN
 INSERT INTO __priv__.sgq_release_rows SELECT r,'chemical_week_metrics',m.week_id,'week_id',ARRAY['kg_crm','crm_input_unit','crm_input_value','crm_cost_per_kg','tunnel_cost_per_kg','extractor_cost_per_kg'],to_jsonb(m),NULL FROM __app__.chemical_week_metrics m WHERE m.week_id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'weeks')x);
 INSERT INTO __priv__.sgq_release_rows SELECT r,'chemical_equipment_metrics',e.id,'id',ARRAY['processed_kg','weight_input_unit','weight_input_value'],to_jsonb(e),NULL FROM __app__.chemical_equipment_metrics e WHERE e.week_id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'weeks')x);
 INSERT INTO __priv__.sgq_release_rows SELECT r,'chemical_weeks',w.id,'id',ARRAY['status','deleted_at'],to_jsonb(w),NULL FROM __app__.chemical_weeks w WHERE w.id=(i->>'expected_legacy_week_id')::uuid;
 INSERT INTO __priv__.sgq_release_rows SELECT r,'laundry_delivery_schedules',s.id,'id',ARRAY['timing_pending','timing_pending_reason'],to_jsonb(s),NULL FROM __app__.laundry_delivery_schedules s WHERE s.id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='entrega');
 INSERT INTO __priv__.sgq_release_rows SELECT r,'laundry_collection_schedules_v2',s.id,'id',ARRAY['timing_pending','timing_pending_reason'],to_jsonb(s),NULL FROM __app__.laundry_collection_schedules_v2 s WHERE s.id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='coleta');
 INSERT INTO __priv__.sgq_release_rows SELECT r,'laundry_deliveries',d.id,'id',ARRAY['timing_pending'],to_jsonb(d),NULL FROM __app__.laundry_deliveries d WHERE d.schedule_id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='entrega');
 INSERT INTO __priv__.sgq_release_rows SELECT r,'laundry_collection_runs_v2',d.id,'id',ARRAY['timing_pending'],to_jsonb(d),NULL FROM __app__.laundry_collection_runs_v2 d WHERE d.schedule_id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='coleta');
END $capture$;

-- @include FUNCOES-FASE1.sql

CREATE TRIGGER trg_laundry_delivery_schedule_audit AFTER INSERT OR UPDATE OR DELETE ON __app__.laundry_delivery_schedules FOR EACH ROW EXECUTE FUNCTION __priv__.audit_laundry_schedule_change();
CREATE TRIGGER trg_laundry_collection_schedule_audit AFTER INSERT OR UPDATE OR DELETE ON __app__.laundry_collection_schedules_v2 FOR EACH ROW EXECUTE FUNCTION __priv__.audit_laundry_schedule_change();
DO $pending$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;
BEGIN
 UPDATE __app__.laundry_delivery_schedules SET timing_pending=true,timing_pending_reason='Horário pendente: preservar horário original até confirmação' WHERE id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='entrega');
 UPDATE __app__.laundry_collection_schedules_v2 SET timing_pending=true,timing_pending_reason='Horário pendente: turno/janela a confirmar, sem alteração automática' WHERE id IN (SELECT (x->>'id')::uuid FROM jsonb_array_elements(i->'windows')x WHERE x->>'kind'='coleta');
 UPDATE __app__.laundry_deliveries d SET timing_pending=true FROM __app__.laundry_delivery_schedules s WHERE s.id=d.schedule_id AND s.timing_pending;
 UPDATE __app__.laundry_collection_runs_v2 d SET timing_pending=true FROM __app__.laundry_collection_schedules_v2 s WHERE s.id=d.schedule_id AND s.timing_pending;
END $pending$;
CREATE TRIGGER trg_laundry_delivery_schedule_validate BEFORE INSERT OR UPDATE ON __app__.laundry_delivery_schedules FOR EACH ROW EXECUTE FUNCTION __priv__.validate_laundry_schedule_window();
CREATE TRIGGER trg_laundry_collection_schedule_validate BEFORE INSERT OR UPDATE ON __app__.laundry_collection_schedules_v2 FOR EACH ROW EXECUTE FUNCTION __priv__.validate_laundry_schedule_window();
CREATE TRIGGER trg_laundry_delivery_timing_pending BEFORE INSERT OR UPDATE ON __app__.laundry_deliveries FOR EACH ROW EXECUTE FUNCTION __priv__.set_laundry_route_timing_pending();
CREATE TRIGGER trg_laundry_collection_timing_pending BEFORE INSERT OR UPDATE ON __app__.laundry_collection_runs_v2 FOR EACH ROW EXECUTE FUNCTION __priv__.set_laundry_route_timing_pending();
CREATE TRIGGER trg_laundry_delivery_prevent_duplicate BEFORE INSERT ON __app__.laundry_deliveries FOR EACH ROW EXECUTE FUNCTION __priv__.prevent_duplicate_laundry_delivery();
CREATE TRIGGER trg_chemical_crm_weight_normalize BEFORE INSERT OR UPDATE OF kg_crm,crm_input_value,crm_input_unit,total_cost ON __app__.chemical_week_metrics FOR EACH ROW EXECUTE FUNCTION __priv__.normalize_chemical_crm_weight();
CREATE TRIGGER trg_chemical_equipment_weight_normalize BEFORE INSERT OR UPDATE ON __app__.chemical_equipment_metrics FOR EACH ROW EXECUTE FUNCTION __priv__.normalize_chemical_equipment_weight();
CREATE TRIGGER trg_chemical_equipment_rates_refresh AFTER INSERT OR UPDATE OR DELETE ON __app__.chemical_equipment_metrics FOR EACH ROW EXECUTE FUNCTION __priv__.refresh_chemical_equipment_rates();
DO $convert$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;w jsonb;
BEGIN
 FOR w IN SELECT value FROM jsonb_array_elements(i->'weeks') LOOP
  UPDATE __app__.chemical_week_metrics SET crm_input_unit='t',crm_input_value=(w#>>'{metrics,kg_crm}')::numeric WHERE week_id=(w->>'id')::uuid;
  UPDATE __app__.chemical_equipment_metrics SET weight_input_unit='t',weight_input_value=processed_kg WHERE week_id=(w->>'id')::uuid;
 END LOOP;
 INSERT INTO __priv__.chemical_history_archive(organization_id,payload,source) VALUES('00000000-0000-0000-0000-000000000001',i->'archive','Acervo legítimo de produção antes da Fase 1') ON CONFLICT(organization_id) DO NOTHING;
 INSERT INTO __app__.access_roles(organization_id,name,protected,revision) SELECT '00000000-0000-0000-0000-000000000001','Logística/Rouparia',false,1 WHERE NOT EXISTS(SELECT 1 FROM __app__.access_roles WHERE organization_id='00000000-0000-0000-0000-000000000001' AND name='Logística/Rouparia');
 -- SQL maintenance is already privileged. Temporarily permit only this owner transaction to call
 -- the existing audited soft-delete function; restore its exact definition before commit.
END $convert$;
DO $soft_delete$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;original text;temporary text;
BEGIN
 original:=pg_get_functiondef('__app__.soft_delete_chemical_week(uuid,text)'::regprocedure);
 temporary:=replace(original,'if not public.has_organization_permission(target.organization_id, ''chemicals.entries.manage'') then','if not public.has_organization_permission(target.organization_id, ''chemicals.entries.manage'') and not (auth.uid() is null and session_user in (''postgres'',''supabase_admin'') and current_setting(''sgq.phase1.input'',true) is not null) then');
 -- Rehearsal rendering may qualify the authorization helper separately.
 temporary:=replace(temporary,'if not __authz__.has_organization_permission(target.organization_id, ''chemicals.entries.manage'') then','if not __authz__.has_organization_permission(target.organization_id, ''chemicals.entries.manage'') and not (auth.uid() is null and session_user in (''postgres'',''supabase_admin'') and current_setting(''sgq.phase1.input'',true) is not null) then');
 IF temporary=original THEN RAISE EXCEPTION 'Forma da função soft-delete mudou: revisar antes de executar';END IF;
 EXECUTE temporary;
 PERFORM __app__.soft_delete_chemical_week((i->>'expected_legacy_week_id')::uuid,'duplicidade da S45 ISO');
 EXECUTE original;
END $soft_delete$;

-- @include ROTINA-AUTOMATICA.sql

REVOKE ALL ON ALL TABLES IN SCHEMA __app__ FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA __app__ FROM anon;
DO $secure_and_finish$
DECLARE i jsonb:=current_setting('sgq.phase1.input')::jsonb;r uuid:=(i->>'run_id')::uuid;x record;actual jsonb;
BEGIN
 FOR x IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='__app__' LOOP
  IF has_function_privilege('anon',x.oid,'EXECUTE') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated,service_role',x.oid::regprocedure);END IF;
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC,anon',x.oid::regprocedure);
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_rows WHERE run_id=r LOOP
  EXECUTE format('SELECT to_jsonb(t) FROM __app__.%I t WHERE %I=$1',x.table_name,x.key_column) INTO actual USING x.row_key;
  UPDATE __priv__.sgq_release_rows SET after_data=actual WHERE run_id=r AND table_name=x.table_name AND row_key=x.row_key;
 END LOOP;
 FOR x IN SELECT * FROM __priv__.sgq_release_objects WHERE run_id=r AND kind='function' LOOP
  UPDATE __priv__.sgq_release_objects SET after_definition=pg_get_functiondef(x.object_name::regprocedure) WHERE run_id=r AND object_name=x.object_name AND kind=x.kind;
 END LOOP;
 FOR x IN SELECT p.oid,n.nspname,p.proname,format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)) signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='__priv__' AND p.proname IN ('can_edit_laundry_windows','validate_laundry_schedule_window','audit_laundry_schedule_change','set_laundry_route_timing_pending','prevent_duplicate_laundry_delivery','normalize_chemical_crm_weight','normalize_chemical_equipment_weight','refresh_chemical_equipment_rates','sync_laundry_delivery_windows_at')) OR (n.nspname='__app__' AND p.proname IN ('get_laundry_schedule_windows','save_laundry_schedule_window','get_chemical_history')) LOOP
  INSERT INTO __priv__.sgq_release_objects VALUES(r,x.signature,'new_function',format('DROP FUNCTION IF EXISTS %s;',x.signature),pg_get_functiondef(x.oid),NULL);
 END LOOP;
 FOR x IN SELECT t.oid,t.tgname,c.relname FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='__app__' AND t.tgname LIKE 'trg_%' AND t.tgname IN ('trg_laundry_delivery_schedule_audit','trg_laundry_collection_schedule_audit','trg_laundry_delivery_schedule_validate','trg_laundry_collection_schedule_validate','trg_laundry_delivery_timing_pending','trg_laundry_collection_timing_pending','trg_laundry_delivery_prevent_duplicate','trg_chemical_crm_weight_normalize','trg_chemical_equipment_weight_normalize','trg_chemical_equipment_rates_refresh') LOOP
  INSERT INTO __priv__.sgq_release_objects VALUES(r,x.relname||'/'||x.tgname,'new_trigger',format('DROP TRIGGER IF EXISTS %I ON __app__.%I;',x.tgname,x.relname),pg_get_triggerdef(x.oid),NULL);
 END LOOP;
 UPDATE __priv__.sgq_release_objects o SET after_acl=p.proacl::text FROM pg_proc p WHERE o.run_id=r AND o.kind IN ('function_acl','new_function') AND p.oid=to_regprocedure(o.object_name);
 UPDATE __priv__.sgq_release_objects o SET after_acl=c.relacl::text FROM pg_class c WHERE o.run_id=r AND o.kind='relation_acl' AND c.oid=to_regclass(o.object_name);
 IF (SELECT count(*) FROM __app__.laundry_delivery_schedules WHERE timing_pending)<>22 OR (SELECT count(*) FROM __app__.laundry_collection_schedules_v2 WHERE timing_pending)<>63 THEN RAISE EXCEPTION 'Contagem de pendências não confere';END IF;
 UPDATE __priv__.sgq_release_runs SET state='applied',applied_at=now() WHERE run_id=r;
 INSERT INTO __app__.audit_events(organization_id,module,entity,entity_id,action,before_data,after_data,reason,source) VALUES('00000000-0000-0000-0000-000000000001','administracao','release',r::text,'aplicar',NULL,jsonb_build_object('version',i->>'release_version','delivery_pending',22,'collection_pending',63),'Fase 1 autorizada; execução de banco por '||session_user,'portal');
END $secure_and_finish$;
