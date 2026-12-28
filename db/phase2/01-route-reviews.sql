-- Fase 2/A. Aplicar e testar somente na homologacao nesta etapa.
-- Nao cria cron, integracao ou envio externo.
ALTER TABLE public.laundry_deliveries DROP CONSTRAINT laundry_deliveries_status_check;
ALTER TABLE public.laundry_deliveries ADD CONSTRAINT laundry_deliveries_status_check CHECK
 (status IN('PENDENTE','EM_ATENDIMENTO','PENDENTE_REVISAO','CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE','NAO_REALIZADA','CANCELADO'));
ALTER TABLE public.laundry_collection_runs_v2
 ADD COLUMN IF NOT EXISTS closure_reason text,
 ADD COLUMN IF NOT EXISTS closed_at timestamptz,
 ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.profiles(id),
 ADD COLUMN IF NOT EXISTS closure_source text;
ALTER TABLE public.laundry_collection_runs_v2 DROP CONSTRAINT laundry_collection_runs_v2_status_check;
ALTER TABLE public.laundry_collection_runs_v2 ADD CONSTRAINT laundry_collection_runs_v2_status_check CHECK
 (status IN('PENDENTE','EM_COLETA','PENDENTE_REVISAO','CONCLUIDA','NAO_REALIZADA','CANCELADA'));

CREATE TABLE public.laundry_route_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 client_id uuid NOT NULL REFERENCES public.laundry_clients(id),
 delivery_id uuid REFERENCES public.laundry_deliveries(id),
 collection_id uuid REFERENCES public.laundry_collection_runs_v2(id),
 previous_status text NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason))>0),
 requested_at timestamptz NOT NULL,
 requested_by uuid REFERENCES public.profiles(id),
 requested_source text NOT NULL CHECK(requested_source IN('automatico','migracao')),
 status text NOT NULL DEFAULT 'ABERTA' CHECK(status IN('ABERTA','RESOLVIDA')),
 resolved_at timestamptz,
 resolved_by uuid REFERENCES public.profiles(id),
 resolution_action text CHECK(resolution_action IN('RETOMAR','NAO_REALIZADA')),
 resolution_note text,
 CHECK((delivery_id IS NOT NULL)::integer+(collection_id IS NOT NULL)::integer=1),
 CHECK((status='ABERTA' AND resolved_at IS NULL AND resolved_by IS NULL AND resolution_action IS NULL AND resolution_note IS NULL)
    OR(status='RESOLVIDA' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL AND resolution_action IS NOT NULL AND length(btrim(resolution_note))>0))
);
CREATE UNIQUE INDEX laundry_delivery_review_open ON public.laundry_route_reviews(delivery_id) WHERE status='ABERTA' AND delivery_id IS NOT NULL;
CREATE UNIQUE INDEX laundry_collection_review_open ON public.laundry_route_reviews(collection_id) WHERE status='ABERTA' AND collection_id IS NOT NULL;
CREATE INDEX laundry_review_queue ON public.laundry_route_reviews(status,requested_at,client_id);
ALTER TABLE public.laundry_route_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.laundry_route_reviews FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.laundry_route_reviews TO authenticated;

CREATE OR REPLACE FUNCTION private.can_review_laundry_client(p_client uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.memberships m JOIN public.profiles p ON p.id=m.profile_id
 JOIN public.organizations o ON o.id=m.organization_id LEFT JOIN public.access_roles a ON a.id=m.access_role_id
 WHERE m.profile_id=auth.uid() AND m.active AND p.active AND o.active AND o.kind='gao'
 AND(coalesce(a.name,m.role_name) IN('Administrador Geral','Administrador','Gestor','Supervisor de Produção','Logística/Rouparia','Gestor de Rouparia')))
 AND EXISTS(SELECT 1 FROM public.gao_my_laundry_scope() s WHERE s.client_id=p_client);
$$;
REVOKE ALL ON FUNCTION private.can_review_laundry_client(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.can_review_laundry_client(uuid) TO authenticated;
CREATE POLICY laundry_route_reviews_supervisor_read ON public.laundry_route_reviews FOR SELECT TO authenticated USING(private.can_review_laundry_client(client_id));

CREATE OR REPLACE FUNCTION private.guard_laundry_review_transition()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx text:=coalesce(current_setting('sgq.route_review',true),'');
 internal_call boolean:=auth.uid() IS NULL AND coalesce(current_setting('role',true),'none') IN('none','postgres','service_role');
 cid uuid;
BEGIN
 IF TG_OP='INSERT' AND NEW.status='PENDENTE_REVISAO' THEN RAISE EXCEPTION 'A revisão exige uma rota existente.' USING ERRCODE='23514';END IF;
 IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
  IF NEW.status='PENDENTE_REVISAO' AND NOT(internal_call AND ctx='queue') THEN RAISE EXCEPTION 'A revisão deve ser registrada com motivo e auditoria.' USING ERRCODE='42501';END IF;
  IF OLD.status='PENDENTE_REVISAO' THEN
   IF TG_TABLE_NAME='laundry_deliveries' THEN SELECT u.client_id INTO cid FROM public.laundry_sectors s JOIN public.laundry_units u ON u.id=s.unit_id WHERE s.id=OLD.sector_id;
   ELSE cid:=OLD.client_id;END IF;
   IF ctx<>'resolve' OR NOT private.can_review_laundry_client(cid) THEN RAISE EXCEPTION 'O supervisor precisa resolver a pendência antes de continuar.' USING ERRCODE='42501';END IF;
   IF NOT EXISTS(SELECT 1 FROM public.laundry_route_reviews r WHERE r.status='ABERTA' AND(r.delivery_id=OLD.id OR r.collection_id=OLD.id)) THEN RAISE EXCEPTION 'Revisão aberta não encontrada.' USING ERRCODE='23514';END IF;
  END IF;
 END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION private.guard_laundry_review_transition() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER route_review_delivery_guard BEFORE INSERT OR UPDATE ON public.laundry_deliveries FOR EACH ROW EXECUTE FUNCTION private.guard_laundry_review_transition();
CREATE TRIGGER route_review_collection_guard BEFORE INSERT OR UPDATE ON public.laundry_collection_runs_v2 FOR EACH ROW EXECUTE FUNCTION private.guard_laundry_review_transition();

CREATE OR REPLACE FUNCTION private.enqueue_laundry_route_review(p_kind text,p_id uuid,p_reason text,p_at timestamptz,p_source text DEFAULT 'automatico')
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cid uuid;old_status text;rid uuid;ctx text:=current_setting('sgq.route_review',true);
BEGIN
 IF auth.uid() IS NOT NULL OR coalesce(current_setting('role',true),'none') NOT IN('none','postgres','service_role') THEN RAISE EXCEPTION 'Operação interna.' USING ERRCODE='42501';END IF;
 IF nullif(btrim(p_reason),'') IS NULL OR p_at IS NULL OR p_source NOT IN('automatico','migracao') THEN RAISE EXCEPTION 'Motivo, instante e origem obrigatórios.';END IF;
 IF p_kind='entrega' THEN
  SELECT d.status,u.client_id INTO old_status,cid FROM public.laundry_deliveries d JOIN public.laundry_sectors s ON s.id=d.sector_id JOIN public.laundry_units u ON u.id=s.unit_id WHERE d.id=p_id FOR UPDATE OF d;
 ELSIF p_kind='coleta' THEN SELECT r.status,r.client_id INTO old_status,cid FROM public.laundry_collection_runs_v2 r WHERE r.id=p_id FOR UPDATE;
 ELSE RAISE EXCEPTION 'Tipo inválido';END IF;
 IF old_status IS NULL THEN RAISE EXCEPTION 'Rota inexistente';END IF;
 IF old_status='PENDENTE_REVISAO' THEN RETURN false;END IF;
 IF old_status NOT IN('PENDENTE','EM_ATENDIMENTO','EM_COLETA') THEN RAISE EXCEPTION 'Rota já encerrada';END IF;
 INSERT INTO public.laundry_route_reviews(client_id,delivery_id,collection_id,previous_status,reason,requested_at,requested_source)
 VALUES(cid,CASE WHEN p_kind='entrega' THEN p_id END,CASE WHEN p_kind='coleta' THEN p_id END,old_status,btrim(p_reason),p_at,p_source) RETURNING id INTO rid;
 PERFORM set_config('sgq.route_review','queue',true);
 IF p_kind='entrega' THEN UPDATE public.laundry_deliveries SET status='PENDENTE_REVISAO',updated_at=clock_timestamp() WHERE id=p_id;
 ELSE UPDATE public.laundry_collection_runs_v2 SET status='PENDENTE_REVISAO',updated_at=clock_timestamp() WHERE id=p_id;END IF;
 PERFORM set_config('sgq.route_review',coalesce(ctx,''),true);
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(NULL,'00000000-0000-0000-0000-000000000001','rouparia','laundry_route_reviews',rid::text,'criar',
 jsonb_build_object('status',old_status),jsonb_build_object('status','PENDENTE_REVISAO','tipo',p_kind,'route_id',p_id,'requested_at',p_at,'actor_kind','sistema','executor',session_user),btrim(p_reason),CASE WHEN p_source='migracao' THEN 'migracao' ELSE 'integracao' END);
 RETURN true;
END$$;
REVOKE ALL ON FUNCTION private.enqueue_laundry_route_review(text,uuid,text,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.guard_laundry_collection_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ctx text:=coalesce(current_setting('sgq.collection_lifecycle',true),'');
 internal_call boolean:=auth.uid() IS NULL AND coalesce(current_setting('role',true),'none') IN('none','postgres','service_role');
BEGIN
 IF TG_OP='UPDATE' THEN
  IF OLD.status IN('CONCLUIDA','NAO_REALIZADA','CANCELADA') AND NEW.status IS DISTINCT FROM OLD.status THEN RAISE EXCEPTION 'Coleta encerrada. Solicite revisão administrativa.' USING ERRCODE='23514';END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status AND(NEW.closure_reason,NEW.closed_at,NEW.closed_by,NEW.closure_source) IS DISTINCT FROM(OLD.closure_reason,OLD.closed_at,OLD.closed_by,OLD.closure_source) THEN RAISE EXCEPTION 'O encerramento não pode ser editado isoladamente.' USING ERRCODE='23514';END IF;
 END IF;
 IF NEW.status='NAO_REALIZADA' AND(TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
  IF TG_OP='UPDATE' AND OLD.status='PENDENTE_REVISAO' AND current_setting('sgq.route_review',true)='resolve' AND private.can_review_laundry_client(OLD.client_id) THEN
   IF nullif(btrim(NEW.closure_reason),'') IS NULL THEN RAISE EXCEPTION 'Justifique a decisão';END IF;
   NEW.closed_at:=clock_timestamp();NEW.closed_by:=auth.uid();NEW.closure_source:='revisao_supervisor';
  ELSE
   IF NOT(internal_call AND ctx='end_of_day') OR TG_OP<>'UPDATE' OR OLD.status<>'PENDENTE'
    OR NEW.closure_reason IS DISTINCT FROM 'Encerrada automaticamente - sem lançamento' OR NEW.closed_at IS NULL
    OR(NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::date<>NEW.service_date
    OR(NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::time<time '23:59'
    OR EXISTS(SELECT 1 FROM public.laundry_collection_bags_v2 b WHERE b.run_id=NEW.id) THEN
    RAISE EXCEPTION 'Encerramento automático somente às 23:59 e sem pesagens.' USING ERRCODE='23514';END IF;
   NEW.closed_by:=NULL;NEW.closure_source:='automatico';
  END IF;
 END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION private.guard_laundry_collection_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER collection_lifecycle_guard BEFORE INSERT OR UPDATE ON public.laundry_collection_runs_v2 FOR EACH ROW EXECUTE FUNCTION private.guard_laundry_collection_lifecycle();

CREATE OR REPLACE FUNCTION private.audit_laundry_collection_closure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='NAO_REALIZADA' AND NEW.status IS DISTINCT FROM OLD.status THEN
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','laundry_collection_runs_v2',NEW.id::text,'atualizar',
 jsonb_build_object('status',OLD.status),jsonb_build_object('status',NEW.status,'closed_at',NEW.closed_at,'closed_by',NEW.closed_by,'closure_source',NEW.closure_source,'actor_kind',CASE WHEN auth.uid() IS NULL THEN 'sistema' ELSE 'usuario' END,'executor',session_user),
 NEW.closure_reason,CASE WHEN auth.uid() IS NULL THEN 'integracao' ELSE 'portal' END);END IF;
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION private.audit_laundry_collection_closure() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER collection_lifecycle_audit AFTER UPDATE ON public.laundry_collection_runs_v2 FOR EACH ROW EXECUTE FUNCTION private.audit_laundry_collection_closure();

CREATE OR REPLACE FUNCTION private.guard_collection_bags_in_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rid uuid;route_status text;
BEGIN
 FOR rid IN SELECT DISTINCT x FROM unnest(CASE WHEN TG_OP='INSERT' THEN ARRAY[NEW.run_id] WHEN TG_OP='DELETE' THEN ARRAY[OLD.run_id] ELSE ARRAY[OLD.run_id,NEW.run_id] END)x LOOP
  SELECT status INTO route_status FROM public.laundry_collection_runs_v2 WHERE id=rid FOR SHARE;
  IF route_status IN('PENDENTE_REVISAO','NAO_REALIZADA') THEN RAISE EXCEPTION 'A coleta depende de revisão do supervisor.' USING ERRCODE='23514';END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END$$;
REVOKE ALL ON FUNCTION private.guard_collection_bags_in_review() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER collection_bags_review_guard BEFORE INSERT OR UPDATE OR DELETE ON public.laundry_collection_bags_v2 FOR EACH ROW EXECUTE FUNCTION private.guard_collection_bags_in_review();

CREATE OR REPLACE FUNCTION public.resolve_laundry_route_review(p_review_id uuid,p_action text,p_note text,p_expected_requested_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.laundry_route_reviews;route_status text;new_status text;ctx text:=current_setting('sgq.route_review',true);bags bigint;kg numeric;
BEGIN
 SELECT * INTO r FROM public.laundry_route_reviews WHERE id=p_review_id FOR UPDATE;
 IF NOT FOUND OR NOT private.can_review_laundry_client(r.client_id) THEN RAISE EXCEPTION 'Revisão não encontrada ou sem permissão.' USING ERRCODE='42501';END IF;
 IF r.status<>'ABERTA' OR r.requested_at IS DISTINCT FROM p_expected_requested_at THEN RAISE EXCEPTION 'A pendência mudou. Atualize a lista.' USING ERRCODE='40001';END IF;
 IF p_action NOT IN('RETOMAR','NAO_REALIZADA') OR nullif(btrim(p_note),'') IS NULL THEN RAISE EXCEPTION 'Escolha a ação e informe a justificativa.' USING ERRCODE='23514';END IF;
 IF r.delivery_id IS NOT NULL THEN SELECT status INTO route_status FROM public.laundry_deliveries WHERE id=r.delivery_id FOR UPDATE;
 ELSE SELECT status INTO route_status FROM public.laundry_collection_runs_v2 WHERE id=r.collection_id FOR UPDATE;END IF;
 IF route_status<>'PENDENTE_REVISAO' THEN RAISE EXCEPTION 'A rota mudou. Atualize a lista.' USING ERRCODE='40001';END IF;
 IF p_action='NAO_REALIZADA' AND r.collection_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.laundry_collection_bags_v2 WHERE run_id=r.collection_id) THEN RAISE EXCEPTION 'Há pesagens registradas. Reabra para conferir e finalizar; os pesos serão preservados.' USING ERRCODE='23514';END IF;
 new_status:=CASE WHEN p_action='RETOMAR' THEN r.previous_status ELSE 'NAO_REALIZADA' END;
 PERFORM set_config('sgq.route_review','resolve',true);
 IF r.delivery_id IS NOT NULL THEN UPDATE public.laundry_deliveries SET status=new_status,closure_reason=CASE WHEN p_action='NAO_REALIZADA' THEN btrim(p_note) ELSE closure_reason END,updated_at=clock_timestamp() WHERE id=r.delivery_id;
 ELSE UPDATE public.laundry_collection_runs_v2 SET status=new_status,closure_reason=CASE WHEN p_action='NAO_REALIZADA' THEN btrim(p_note) ELSE closure_reason END,updated_at=clock_timestamp() WHERE id=r.collection_id;END IF;
 UPDATE public.laundry_route_reviews SET status='RESOLVIDA',resolved_at=clock_timestamp(),resolved_by=auth.uid(),resolution_action=p_action,resolution_note=btrim(p_note) WHERE id=r.id;
 PERFORM set_config('sgq.route_review',coalesce(ctx,''),true);
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','laundry_route_reviews',r.id::text,'atualizar',
 jsonb_build_object('status','ABERTA','route_status','PENDENTE_REVISAO'),jsonb_build_object('status','RESOLVIDA','route_status',new_status,'resolution_action',p_action,'actor_kind','usuario'),btrim(p_note),'portal');
 RETURN jsonb_build_object('review_id',r.id,'status',new_status);
END$$;
REVOKE ALL ON FUNCTION public.resolve_laundry_route_review(uuid,text,text,timestamptz) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.resolve_laundry_route_review(uuid,text,text,timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_laundry_route_reviews()
RETURNS TABLE(review_id uuid,kind text,route_id uuid,client_id uuid,client_name text,sector_name text,service_date date,shift text,reason text,requested_at timestamptz,previous_status text,bag_count bigint,weight_kg numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT r.id,CASE WHEN r.delivery_id IS NOT NULL THEN 'entrega' ELSE 'coleta' END,coalesce(r.delivery_id,r.collection_id),r.client_id,cli.name,s.name,coalesce(d.service_date,c.service_date),coalesce(ds.shift,c.shift),r.reason,r.requested_at,r.previous_status,
 CASE WHEN r.collection_id IS NULL THEN 0 ELSE(SELECT count(*) FROM public.laundry_collection_bags_v2 b WHERE b.run_id=r.collection_id) END,
 CASE WHEN r.collection_id IS NULL THEN 0 ELSE coalesce((SELECT sum(b.weight_kg) FROM public.laundry_collection_bags_v2 b WHERE b.run_id=r.collection_id),0) END
 FROM public.laundry_route_reviews r LEFT JOIN public.laundry_deliveries d ON d.id=r.delivery_id LEFT JOIN public.laundry_delivery_schedules ds ON ds.id=d.schedule_id LEFT JOIN public.laundry_collection_runs_v2 c ON c.id=r.collection_id JOIN public.laundry_clients cli ON cli.id=r.client_id JOIN public.laundry_sectors s ON s.id=coalesce(d.sector_id,c.sector_id)
 WHERE r.status='ABERTA' AND private.can_review_laundry_client(r.client_id) ORDER BY coalesce(d.service_date,c.service_date),r.requested_at,r.id;
$$;
REVOKE ALL ON FUNCTION public.list_laundry_route_reviews() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.list_laundry_route_reviews() TO authenticated;
