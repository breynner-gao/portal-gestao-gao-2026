-- Review/test in homologation first. This migration does not create a cron job.
ALTER TABLE public.laundry_deliveries
 ADD COLUMN IF NOT EXISTS closure_reason text,
 ADD COLUMN IF NOT EXISTS closed_at timestamptz,
 ADD COLUMN IF NOT EXISTS closed_by uuid REFERENCES public.profiles(id),
 ADD COLUMN IF NOT EXISTS closure_source text;
ALTER TABLE public.laundry_deliveries DROP CONSTRAINT laundry_deliveries_status_check;
ALTER TABLE public.laundry_deliveries ADD CONSTRAINT laundry_deliveries_status_check
 CHECK(status IN ('PENDENTE','EM_ATENDIMENTO','CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE','NAO_REALIZADA','CANCELADO'));

CREATE OR REPLACE FUNCTION private.guard_laundry_delivery_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE internal_call boolean:=auth.uid() IS NULL AND coalesce(current_setting('role',true),'none') IN ('none','postgres','service_role');
 context text:=coalesce(current_setting('sgq.delivery_lifecycle',true),'');
 terminal boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  terminal:=OLD.status IN ('CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE','NAO_REALIZADA','CANCELADO');
  IF terminal AND NEW.status IS DISTINCT FROM OLD.status AND NOT(internal_call AND context='repair') THEN
   RAISE EXCEPTION 'Esta rota já foi encerrada. Solicite uma revisão administrativa com histórico.' USING ERRCODE='23514';
  END IF;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
   IF (NEW.closure_reason,NEW.closed_at,NEW.closed_by,NEW.closure_source) IS DISTINCT FROM (OLD.closure_reason,OLD.closed_at,OLD.closed_by,OLD.closure_source) THEN
    RAISE EXCEPTION 'Os dados do encerramento não podem ser alterados isoladamente.' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
  END IF;
 END IF;
 IF NEW.status IN ('NAO_ENTREGUE','NAO_HOUVE_ENTREGA') THEN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'O registro de Não entregue exige um usuário identificado.' USING ERRCODE='42501';END IF;
  IF nullif(btrim(NEW.closure_reason),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo de Não entregue.' USING ERRCODE='23514';END IF;
  NEW.closure_reason:=btrim(NEW.closure_reason);NEW.closed_by:=auth.uid();NEW.closed_at:=clock_timestamp();NEW.closure_source:='manual';
 ELSIF NEW.status='NAO_REALIZADA' THEN
  IF NOT(internal_call AND context='end_of_day') OR NEW.closure_reason IS DISTINCT FROM 'Encerrada automaticamente - sem lançamento'
   OR (TG_OP='UPDATE' AND OLD.status<>'PENDENTE') OR NEW.closed_at IS NULL
   OR (NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::date<>NEW.service_date
   OR (NEW.closed_at AT TIME ZONE 'America/Sao_Paulo')::time<time '23:59' THEN
   RAISE EXCEPTION 'O encerramento automático ocorre somente às 23:59 para rotas pendentes.' USING ERRCODE='23514';
  END IF;
  NEW.closed_by:=NULL;NEW.closure_source:='automatico';
 ELSIF internal_call AND context='repair' THEN
  NEW.closure_reason:=NULL;NEW.closed_at:=NULL;NEW.closed_by:=NULL;NEW.closure_source:=NULL;
 ELSIF TG_OP='INSERT' OR (NEW.closure_reason,NEW.closed_at,NEW.closed_by,NEW.closure_source) IS DISTINCT FROM (OLD.closure_reason,OLD.closed_at,OLD.closed_by,OLD.closure_source) THEN
  NEW.closure_reason:=NULL;NEW.closed_at:=NULL;NEW.closed_by:=NULL;NEW.closure_source:=NULL;
 END IF;
 IF TG_OP='UPDATE' THEN NEW.updated_at:=coalesce(NEW.closed_at,clock_timestamp());END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_laundry_delivery_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_lifecycle_guard BEFORE INSERT OR UPDATE ON public.laundry_deliveries
 FOR EACH ROW EXECUTE FUNCTION private.guard_laundry_delivery_lifecycle();

CREATE OR REPLACE FUNCTION private.audit_laundry_delivery_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE why text;actor_kind text;prev jsonb;
BEGIN
 IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW;END IF;
 IF TG_OP='INSERT' AND NEW.status NOT IN ('NAO_REALIZADA','NAO_ENTREGUE','NAO_HOUVE_ENTREGA') THEN RETURN NEW;END IF;
 why:=CASE WHEN current_setting('sgq.delivery_lifecycle',true)='repair' THEN 'correção da passagem da Fase 1'
  ELSE coalesce(NEW.closure_reason,'Mudança de situação da entrega') END;
 actor_kind:=CASE WHEN NEW.closure_source='automatico' THEN 'sistema' WHEN auth.uid() IS NOT NULL THEN 'usuario' ELSE 'manutencao' END;
 IF TG_OP='UPDATE' THEN prev:=jsonb_build_object('status',OLD.status,'closure_reason',OLD.closure_reason,'closed_at',OLD.closed_at,'closed_by',OLD.closed_by,'closure_source',OLD.closure_source);ELSE prev:='{}';END IF;
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','laundry_deliveries',NEW.id::text,'atualizar',prev,
 jsonb_build_object('status',NEW.status,'closure_reason',NEW.closure_reason,'closed_at',NEW.closed_at,'closed_by',NEW.closed_by,'closure_source',NEW.closure_source,'actor_kind',actor_kind,'executor',session_user,'service_date',NEW.service_date),why,
 CASE WHEN NEW.closure_source='automatico' THEN 'integracao' WHEN auth.uid() IS NULL THEN 'migracao' ELSE 'portal' END);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.audit_laundry_delivery_lifecycle() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_lifecycle_audit AFTER INSERT OR UPDATE ON public.laundry_deliveries
 FOR EACH ROW EXECUTE FUNCTION private.audit_laundry_delivery_lifecycle();

CREATE OR REPLACE FUNCTION private.close_pending_laundry_deliveries_at(p_service_date date,p_at timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE affected integer:=0;previous_context text:=current_setting('sgq.delivery_lifecycle',true);
BEGIN
 -- Never catch up previous dates: historical open routes require a separate review.
 IF auth.uid() IS NOT NULL OR p_service_date IS DISTINCT FROM (p_at AT TIME ZONE 'America/Sao_Paulo')::date
  OR (p_at AT TIME ZONE 'America/Sao_Paulo')::time<time '23:59' THEN RETURN 0;END IF;
 PERFORM set_config('sgq.delivery_lifecycle','end_of_day',true);
 UPDATE public.laundry_deliveries SET status='NAO_REALIZADA',closed_at=p_at,
  closure_reason='Encerrada automaticamente - sem lançamento',closure_source='automatico',closed_by=NULL
 WHERE service_date=p_service_date AND status='PENDENTE';
 GET DIAGNOSTICS affected=ROW_COUNT;
 PERFORM set_config('sgq.delivery_lifecycle',coalesce(previous_context,''),true);
 RETURN affected;
END $$;
REVOKE ALL ON FUNCTION private.close_pending_laundry_deliveries_at(date,timestamptz) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.mark_laundry_delivery_not_delivered(p_delivery_id uuid,p_reason text,p_expected_updated_at timestamptz)
RETURNS public.laundry_deliveries LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result public.laundry_deliveries;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre com seu usuário para registrar a entrega.' USING ERRCODE='42501';END IF;
 IF nullif(btrim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'Informe o motivo de Não entregue.' USING ERRCODE='23514';END IF;
 SELECT * INTO result FROM public.laundry_deliveries WHERE id=p_delivery_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Rota não encontrada ou acesso não permitido.' USING ERRCODE='42501';END IF;
 IF result.status NOT IN ('PENDENTE','EM_ATENDIMENTO') OR result.updated_at IS DISTINCT FROM p_expected_updated_at THEN
  RAISE EXCEPTION 'Esta rota mudou. Atualize antes de continuar.' USING ERRCODE='40001';
 END IF;
 UPDATE public.laundry_deliveries SET status='NAO_ENTREGUE',closure_reason=btrim(p_reason) WHERE id=p_delivery_id RETURNING * INTO result;
 IF NOT FOUND THEN RAISE EXCEPTION 'Acesso de alteração não permitido.' USING ERRCODE='42501';END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.mark_laundry_delivery_not_delivered(uuid,text,timestamptz) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.mark_laundry_delivery_not_delivered(uuid,text,timestamptz) TO authenticated;
