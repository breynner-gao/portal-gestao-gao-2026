-- Maintenance only; run first in homologation. Dates to preserve are mandatory.
CREATE OR REPLACE FUNCTION private.migrate_laundry_delivery_signatures(p_preserve_from date,p_preserve_to date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r record;image text;pure boolean;copied integer:=0;cleaned integer:=0;invalid integer:=0;conflicts integer:=0;
BEGIN
 IF p_preserve_from IS NULL OR p_preserve_to IS NULL OR p_preserve_to<p_preserve_from THEN RAISE EXCEPTION 'Informe o período protegido';END IF;
 FOR r IN SELECT id,signature_data,observation FROM public.laundry_deliveries
 WHERE service_date NOT BETWEEN p_preserve_from AND p_preserve_to AND observation LIKE '%data:image/png;base64,%' ORDER BY id FOR UPDATE LOOP
  pure:=btrim(r.observation) ~ '^(Assinatura do cliente:[[:space:]]*)?data:image/png;base64,[A-Za-z0-9+/=]+$';
  image:=CASE WHEN btrim(r.observation) ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' THEN btrim(r.observation)
   ELSE substring(r.observation from 'Assinatura do cliente:[[:space:]]*(data:image/png;base64,[A-Za-z0-9+/=]+)') END;
  IF regexp_count(r.observation,'data:image/png;base64,')<>1 OR NOT private.valid_laundry_delivery_signature(image) THEN invalid:=invalid+1;CONTINUE;END IF;
  IF nullif(r.signature_data,'') IS NULL THEN
   UPDATE public.laundry_deliveries SET signature_data=image WHERE id=r.id;
   copied:=copied+1;
  ELSIF r.signature_data IS DISTINCT FROM image THEN conflicts:=conflicts+1;CONTINUE;END IF;
  -- Never erase mixed observations or erase before checking the canonical image.
  IF pure THEN
   UPDATE public.laundry_deliveries SET observation=NULL WHERE id=r.id AND signature_data=image;
   IF NOT FOUND THEN RAISE EXCEPTION 'Assinatura não confere; observação preservada';END IF;
   INSERT INTO public.audit_events(organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
   VALUES('00000000-0000-0000-0000-000000000001','rouparia','laundry_deliveries',r.id::text,'limpar_observacao_assinatura',
    jsonb_build_object('observation_kind','signature_only','characters',length(r.observation)),
    jsonb_build_object('observation_null',true,'signature_verified',true),
    'Assinatura conferida em signature_data; observação exclusiva de assinatura removida','migracao');
   cleaned:=cleaned+1;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('copied',copied,'cleaned_signature_only',cleaned,'invalid_skipped',invalid,'conflicts_skipped',conflicts,'preserved_from',p_preserve_from,'preserved_to',p_preserve_to);
END $$;
REVOKE ALL ON FUNCTION private.migrate_laundry_delivery_signatures(date,date) FROM PUBLIC,anon,authenticated,service_role;
