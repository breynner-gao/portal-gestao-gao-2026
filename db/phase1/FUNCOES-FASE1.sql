CREATE OR REPLACE FUNCTION __app__.classify_laundry_delivery_sla(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN p_window_start IS NULL OR p_window_end IS NULL OR p_window_end<=p_window_start THEN NULL WHEN p_completed_at IS NULL AND now()>p_window_end THEN 'NAO_ENTREGUE' WHEN p_completed_at IS NULL THEN 'PENDENTE' WHEN p_completed_at<p_window_start THEN 'ANTECIPADA' WHEN p_completed_at<=p_window_end THEN 'NO_PRAZO' ELSE 'ATRASADA' END;
$function$;
REVOKE ALL ON FUNCTION __app__.classify_laundry_delivery_sla(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION __app__.classify_laundry_delivery_sla(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION __app__.get_chemical_history()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE org uuid:='00000000-0000-0000-0000-000000000001'; result jsonb;
BEGIN
 IF NOT(__authz__.has_organization_permission(org,'chemicals.entries.view') OR __authz__.has_organization_permission(org,'chemicals.dashboard.view') OR __authz__.has_organization_permission(org,'chemicals.entries.manage')) THEN RAISE EXCEPTION 'Sem permissão para consultar custos químicos.' USING ERRCODE='42501';END IF;
 WITH archive AS(
 SELECT a.value||jsonb_build_object('calendar_basis','LEGACY','calendarLabel','Calendário antigo','source','Histórico preservado no banco') AS payload,(a.value->>'week')::integer AS week
 FROM __priv__.chemical_history_archive h CROSS JOIN LATERAL jsonb_array_elements(h.payload->'weeks') a WHERE h.organization_id=org
 AND NOT EXISTS(SELECT 1 FROM __app__.chemical_weeks w WHERE w.organization_id=org AND w.week_year=2026 AND w.week_number=(a.value->>'week')::integer)
 ), current_weeks AS(
 SELECT DISTINCT ON(w.week_year,w.week_number) w.* FROM __app__.chemical_weeks w WHERE w.organization_id=org AND w.deleted_at IS NULL AND w.status='active' ORDER BY w.week_year,w.week_number,(w.calendar_basis='ISO') DESC
 ), db AS(
 SELECT w.week_number AS week,jsonb_build_object('week',w.week_number,'year',w.week_year,'period',to_char(w.sunday,'DD/MM')||' a '||to_char(w.saturday,'DD/MM'),'startDate',w.sunday,'endDate',w.saturday,'calendar_basis',w.calendar_basis,'calendarLabel',CASE WHEN w.calendar_basis='LEGACY' THEN 'Calendário antigo' ELSE 'Semana ISO' END,'source','Banco · chemical_weeks','crm',m.kg_crm,'costTotal',m.total_cost,'costKg',m.crm_cost_per_kg,'costCRM',m.crm_cost_per_kg,'centavosKg',m.crm_centavos_per_kg,'products',coalesce((SELECT jsonb_object_agg(product,liters*1000) FROM(SELECT p.name AS product,sum(c.consumption_liters) AS liters FROM __app__.chemical_consumptions c JOIN __app__.chemical_products p ON p.id=c.product_id WHERE c.week_id=w.id GROUP BY p.name)t),'{}'::jsonb)) AS payload
 FROM current_weeks w JOIN __app__.chemical_week_metrics m ON m.week_id=w.id
 ) SELECT jsonb_build_object('weeks',coalesce(jsonb_agg(payload ORDER BY week),'[]'),'source','Supabase Portal SGQ') INTO result FROM(SELECT week,payload FROM archive UNION ALL SELECT week,payload FROM db)x;
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION __app__.get_chemical_history() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION __app__.get_chemical_history() TO authenticated;

CREATE OR REPLACE FUNCTION __app__.save_laundry_schedule_window(p_id uuid, p_kind text, p_start time without time zone, p_end time without time zone, p_shift text, p_active boolean, p_expected_updated_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b jsonb;a jsonb;
BEGIN
 IF NOT __priv__.can_edit_laundry_windows(false) THEN RAISE EXCEPTION 'Sem permissão para editar janelas.' USING ERRCODE='42501';END IF;
 IF p_kind='entrega' THEN
 SELECT to_jsonb(s) INTO b FROM __app__.laundry_delivery_schedules s WHERE s.id=p_id FOR UPDATE;
 IF (b->>'updated_at')::timestamptz IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'Outra pessoa alterou esta janela. Atualize a lista.' USING ERRCODE='40001';END IF;
 UPDATE __app__.laundry_delivery_schedules SET scheduled_time=p_start,window_end=p_end,shift=p_shift,active=p_active WHERE id=p_id RETURNING to_jsonb(laundry_delivery_schedules) INTO a;
 ELSE
 IF p_kind<>'coleta' THEN RAISE EXCEPTION 'Tipo inválido';END IF;
 SELECT to_jsonb(s) INTO b FROM __app__.laundry_collection_schedules_v2 s WHERE s.id=p_id FOR UPDATE;
 IF (b->>'updated_at')::timestamptz IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'Outra pessoa alterou esta janela. Atualize a lista.' USING ERRCODE='40001';END IF;
 UPDATE __app__.laundry_collection_schedules_v2 SET scheduled_time=p_start,scheduled_start=p_start,scheduled_end=p_end,shift=p_shift,active=p_active WHERE id=p_id RETURNING to_jsonb(laundry_collection_schedules_v2) INTO a;
 END IF;
 IF b IS NULL THEN RAISE EXCEPTION 'Janela não encontrada';END IF;
 RETURN a;
END $function$;
REVOKE ALL ON FUNCTION __app__.save_laundry_schedule_window(p_id uuid, p_kind text, p_start time without time zone, p_end time without time zone, p_shift text, p_active boolean, p_expected_updated_at timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION __app__.save_laundry_schedule_window(p_id uuid, p_kind text, p_start time without time zone, p_end time without time zone, p_shift text, p_active boolean, p_expected_updated_at timestamp with time zone) TO authenticated;

CREATE OR REPLACE FUNCTION __app__.get_laundry_schedule_windows()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT __priv__.can_edit_laundry_windows(false) THEN RAISE EXCEPTION 'Acesso restrito à administração e Logística/Rouparia.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('rows',(
 SELECT coalesce(jsonb_agg(to_jsonb(z) ORDER BY client,sector,weekday,shift,start_time),'[]') FROM (
 SELECT s.id,'entrega'::text AS kind,c.name AS client,x.name AS sector,s.weekday,s.shift,s.scheduled_time AS start_time,s.window_end AS end_time,s.active,s.timing_pending,s.timing_pending_reason,s.updated_at
 FROM __app__.laundry_delivery_schedules s JOIN __app__.laundry_sectors x ON x.id=s.sector_id JOIN __app__.laundry_units u ON u.id=x.unit_id JOIN __app__.laundry_clients c ON c.id=u.client_id
 UNION ALL SELECT s.id,'coleta',c.name,x.name,s.weekday,s.shift,coalesce(s.scheduled_start,s.scheduled_time),s.scheduled_end,s.active,s.timing_pending,s.timing_pending_reason,s.updated_at FROM __app__.laundry_collection_schedules_v2 s JOIN __app__.laundry_sectors x ON x.id=s.sector_id JOIN __app__.laundry_units u ON u.id=x.unit_id JOIN __app__.laundry_clients c ON c.id=u.client_id
 )z));
END $function$;
REVOKE ALL ON FUNCTION __app__.get_laundry_schedule_windows() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION __app__.get_laundry_schedule_windows() TO authenticated;

CREATE OR REPLACE FUNCTION __app__.laundry_delivery_sla_minutes(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 SELECT CASE WHEN p_window_start IS NULL OR p_window_end IS NULL OR p_window_end<=p_window_start OR p_completed_at IS NULL THEN NULL WHEN p_completed_at<p_window_start THEN -ceil(extract(epoch from(p_window_start-p_completed_at))/60.0)::integer WHEN p_completed_at<=p_window_end THEN 0 ELSE ceil(extract(epoch from(p_completed_at-p_window_end))/60.0)::integer END;
$function$;
REVOKE ALL ON FUNCTION __app__.laundry_delivery_sla_minutes(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION __app__.laundry_delivery_sla_minutes(p_window_start timestamp with time zone, p_window_end timestamp with time zone, p_completed_at timestamp with time zone) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.normalize_chemical_crm_weight()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF TG_OP='INSERT' OR NEW.crm_input_value IS DISTINCT FROM OLD.crm_input_value OR NEW.crm_input_unit IS DISTINCT FROM OLD.crm_input_unit THEN
  IF NEW.crm_input_value IS NOT NULL THEN
   IF NEW.crm_input_value<0 THEN RAISE EXCEPTION 'Peso CRM não pode ser negativo'; END IF;
   NEW.kg_crm:=NEW.crm_input_value*CASE WHEN NEW.crm_input_unit='t' THEN 1000 ELSE 1 END;
  END IF;
 ELSIF NEW.kg_crm IS DISTINCT FROM OLD.kg_crm THEN
  NEW.crm_input_unit:='kg';NEW.crm_input_value:=NEW.kg_crm;
 END IF;
 NEW.crm_cost_per_kg:=CASE WHEN NEW.kg_crm>0 THEN NEW.total_cost/NEW.kg_crm ELSE NULL END;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION __priv__.normalize_chemical_crm_weight() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.normalize_chemical_equipment_weight()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF TG_OP='INSERT' OR NEW.weight_input_unit IS DISTINCT FROM OLD.weight_input_unit OR NEW.weight_input_value IS DISTINCT FROM OLD.weight_input_value THEN
  IF NEW.weight_input_value IS NOT NULL THEN
   IF NEW.weight_input_value<0 THEN RAISE EXCEPTION 'Peso não pode ser negativo';END IF;
   NEW.processed_kg:=NEW.weight_input_value*CASE WHEN NEW.weight_input_unit='t' THEN 1000 ELSE 1 END;
  END IF;
 ELSIF NEW.processed_kg IS DISTINCT FROM OLD.processed_kg THEN
  NEW.weight_input_unit:='kg';NEW.weight_input_value:=NEW.processed_kg;
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION __priv__.normalize_chemical_equipment_weight() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.prevent_duplicate_laundry_delivery()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF NEW.schedule_id IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.schedule_id::text||'/'||NEW.service_date::text,0));
  IF EXISTS(SELECT 1 FROM __app__.laundry_deliveries d WHERE d.schedule_id=NEW.schedule_id AND d.service_date=NEW.service_date) THEN RAISE EXCEPTION 'A rota já existe neste dia. Atualize a fila.' USING ERRCODE='23505';END IF;
 END IF;RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION __priv__.prevent_duplicate_laundry_delivery() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.refresh_chemical_equipment_rates()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE wid uuid;
BEGIN
 wid:=CASE WHEN TG_OP='DELETE' THEN OLD.week_id ELSE NEW.week_id END;
 UPDATE __app__.chemical_week_metrics m SET
 tunnel_cost_per_kg=(SELECT e.calculated_cost/nullif(e.processed_kg,0) FROM __app__.chemical_equipment_metrics e WHERE e.week_id=wid AND e.equipment='tunel'),
 extractor_cost_per_kg=(SELECT e.calculated_cost/nullif(e.processed_kg,0) FROM __app__.chemical_equipment_metrics e WHERE e.week_id=wid AND e.equipment='extratora'),updated_at=now()
 WHERE m.week_id=wid;
 RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION __priv__.refresh_chemical_equipment_rates() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.audit_laundry_schedule_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b jsonb;a jsonb;uid uuid:=auth.uid();
BEGIN
 b:=CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
 a:=CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
 IF TG_OP='UPDATE' AND (b-'updated_at') IS NOT DISTINCT FROM (a-'updated_at') THEN RETURN NEW;END IF;
 INSERT INTO __app__.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(uid,'00000000-0000-0000-0000-000000000001'::uuid,'rouparia',TG_TABLE_NAME,coalesce(a->>'id',b->>'id'),lower(TG_OP),b,a,
 CASE WHEN uid IS NULL THEN 'Portal SGQ: alteração no banco por '||session_user||'; papel '||coalesce(current_setting('role',true),'não informado')||'; sem sessão de usuário do portal' ELSE 'Portal SGQ: alteração de programação auditada no banco' END,'portal');
 IF TG_OP<>'DELETE' THEN
  IF TG_TABLE_NAME='laundry_delivery_schedules' THEN
   UPDATE __app__.laundry_deliveries SET timing_pending=NEW.timing_pending WHERE schedule_id=NEW.id AND service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND timing_pending IS DISTINCT FROM NEW.timing_pending;
  ELSE
   UPDATE __app__.laundry_collection_runs_v2 SET timing_pending=NEW.timing_pending WHERE schedule_id=NEW.id AND service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND timing_pending IS DISTINCT FROM NEW.timing_pending;
  END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $function$;
REVOKE ALL ON FUNCTION __priv__.audit_laundry_schedule_change() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.validate_laundry_schedule_window()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a time;b time;needs_validation boolean;mutated boolean;before_row jsonb;
BEGIN
 IF TG_OP='INSERT' THEN before_row:='{}';ELSE before_row:=to_jsonb(OLD);END IF;
 IF TG_TABLE_NAME='laundry_delivery_schedules' THEN a:=NEW.scheduled_time;b:=NEW.window_end;
 ELSE a:=coalesce(NEW.scheduled_start,NEW.scheduled_time);b:=NEW.scheduled_end; END IF;
 mutated:=TG_OP='INSERT' OR (to_jsonb(NEW)-ARRAY['updated_at','timing_pending','timing_pending_reason']) IS DISTINCT FROM (before_row-ARRAY['updated_at','timing_pending','timing_pending_reason']);
 IF mutated AND auth.uid() IS NOT NULL AND NOT __priv__.can_edit_laundry_windows(false) THEN RAISE EXCEPTION 'Somente Administrador e Logística/Rouparia podem editar janelas.' USING ERRCODE='42501';END IF;
 needs_validation:=TG_OP='INSERT' OR
 (to_jsonb(NEW)->'scheduled_time',to_jsonb(NEW)->'scheduled_start',to_jsonb(NEW)->'scheduled_end',to_jsonb(NEW)->'window_end',NEW.shift)
 IS DISTINCT FROM (before_row->'scheduled_time',before_row->'scheduled_start',before_row->'scheduled_end',before_row->'window_end',before_row->>'shift');
 IF needs_validation THEN
  IF a IS NULL OR b IS NULL OR b<=a THEN RAISE EXCEPTION 'Informe início e fim válidos; o fim deve ser maior que o início.' USING ERRCODE='22023';END IF;
  IF NOT ((NEW.shift='MANHA' AND a>=time '03:00' AND b<=time '12:00') OR (NEW.shift='TARDE' AND a>=time '12:01' AND b<=time '17:00') OR (NEW.shift='NOITE' AND a>=time '17:01' AND b<=time '22:00')) THEN RAISE EXCEPTION 'Janela fora do turno: Manhã 03:00–12:00; Tarde 12:01–17:00; Noite 17:01–22:00.' USING ERRCODE='22023';END IF;
  NEW.timing_pending:=false;NEW.timing_pending_reason:=NULL;
 ELSIF TG_OP='UPDATE' THEN
  NEW.timing_pending:=OLD.timing_pending;NEW.timing_pending_reason:=OLD.timing_pending_reason;
 END IF;
 NEW.updated_at:=now();RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION __priv__.validate_laundry_schedule_window() FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.can_edit_laundry_windows(admin_only boolean DEFAULT false)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM __app__.memberships m JOIN __app__.access_roles r ON r.id=m.access_role_id WHERE m.profile_id=auth.uid() AND m.active AND m.organization_id='00000000-0000-0000-0000-000000000001' AND (r.name='Administrador Geral' OR (NOT admin_only AND r.name='Logística/Rouparia')));
$function$;
REVOKE ALL ON FUNCTION __priv__.can_edit_laundry_windows(admin_only boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION __priv__.set_laundry_route_timing_pending()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 IF TG_TABLE_NAME='laundry_deliveries' THEN SELECT timing_pending INTO NEW.timing_pending FROM __app__.laundry_delivery_schedules WHERE id=NEW.schedule_id;
 ELSE SELECT timing_pending INTO NEW.timing_pending FROM __app__.laundry_collection_schedules_v2 WHERE id=NEW.schedule_id;END IF;
 NEW.timing_pending:=coalesce(NEW.timing_pending,false);RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION __priv__.set_laundry_route_timing_pending() FROM PUBLIC,anon,authenticated,service_role;
