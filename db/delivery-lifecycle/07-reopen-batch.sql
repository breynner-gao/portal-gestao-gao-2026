-- Owner-only maintenance; explicit original snapshots, never a dynamic date-wide update.
CREATE OR REPLACE FUNCTION private.reopen_laundry_delivery_batch(p_expected jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;hist_before text;hist_after text;previous_context text:=current_setting('sgq.delivery_lifecycle',true);
BEGIN
 IF jsonb_typeof(p_expected)<>'array' OR jsonb_array_length(p_expected)<>18 OR p_reason IS DISTINCT FROM 'correção da passagem da Fase 1' THEN RAISE EXCEPTION 'Lote explícito de 18 e motivo autorizado são obrigatórios';END IF;
 IF (SELECT count(distinct x.id) FROM jsonb_to_recordset(p_expected)x(id uuid))<>18 THEN RAISE EXCEPTION 'IDs duplicados ou inválidos';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_expected)x(service_date date) WHERE x.service_date IS NULL OR x.service_date BETWEEN '2026-12-19' AND '2026-12-22') THEN RAISE EXCEPTION 'Datas protegidas';END IF;
 SELECT md5(jsonb_agg(to_jsonb(d) ORDER BY id)::text) INTO hist_before FROM public.laundry_deliveries d WHERE service_date BETWEEN '2026-12-19' AND '2026-12-22';
 PERFORM d.id FROM public.laundry_deliveries d JOIN jsonb_to_recordset(p_expected)x(id uuid) USING(id) ORDER BY d.id FOR UPDATE OF d;
 SELECT count(*) INTO n FROM public.laundry_deliveries d JOIN jsonb_to_recordset(p_expected)x(id uuid,service_date date,updated_at timestamptz,closure_reason text) USING(id)
 WHERE d.service_date=x.service_date AND d.updated_at=x.updated_at AND d.status='NAO_ENTREGUE' AND d.started_at IS NULL AND d.completed_at IS NULL AND d.closure_reason IS NOT DISTINCT FROM x.closure_reason;
 IF n<>18 THEN RAISE EXCEPTION 'O lote mudou: % de 18 ainda elegíveis. Nenhuma reabertura aplicada.',n;END IF;
 PERFORM set_config('sgq.delivery_lifecycle','repair',true);
 UPDATE public.laundry_deliveries d SET status='PENDENTE',closure_reason=NULL,closed_at=NULL,closed_by=NULL,closure_source=NULL
 FROM jsonb_to_recordset(p_expected)x(id uuid) WHERE d.id=x.id;
 GET DIAGNOSTICS n=ROW_COUNT;
 PERFORM set_config('sgq.delivery_lifecycle',coalesce(previous_context,''),true);
 SELECT md5(jsonb_agg(to_jsonb(d) ORDER BY id)::text) INTO hist_after FROM public.laundry_deliveries d WHERE service_date BETWEEN '2026-12-19' AND '2026-12-22';
 IF n<>18 OR hist_before IS DISTINCT FROM hist_after THEN RAISE EXCEPTION 'Reabertura ou preservação do histórico falhou';END IF;
 RETURN jsonb_build_object('reopened',n,'reason',p_reason,'protected_history_unchanged',true);
END $$;
REVOKE ALL ON FUNCTION private.reopen_laundry_delivery_batch(jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
