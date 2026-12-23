-- New completions require a signature. Existing historical rows are not rewritten.
CREATE OR REPLACE FUNCTION private.valid_laundry_delivery_signature(p_data text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE image bytea;
BEGIN
 IF p_data IS NULL OR length(p_data)>2800000 OR p_data !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' THEN RETURN false;END IF;
 BEGIN image:=decode(split_part(p_data,',',2),'base64');EXCEPTION WHEN OTHERS THEN RETURN false;END;
 IF octet_length(image)<45 THEN RETURN false;END IF;
 RETURN substring(image from 1 for 8)=decode('89504e470d0a1a0a','hex')
  AND substring(image from 13 for 4)=decode('49484452','hex')
  AND (get_byte(image,16)+get_byte(image,17)+get_byte(image,18)+get_byte(image,19))>0
  AND (get_byte(image,20)+get_byte(image,21)+get_byte(image,22)+get_byte(image,23))>0;
END $$;
REVOKE ALL ON FUNCTION private.valid_laundry_delivery_signature(text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.guard_laundry_delivery_signature()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE completing boolean;changed_signature boolean;
BEGIN
 IF TG_OP='INSERT' THEN completing:=NEW.status IN ('CONCLUIDO','CONCLUIDO_COM_FALHA');changed_signature:=nullif(NEW.signature_data,'') IS NOT NULL;
 ELSE completing:=NEW.status IN ('CONCLUIDO','CONCLUIDO_COM_FALHA') AND NEW.status IS DISTINCT FROM OLD.status;
  changed_signature:=NEW.signature_data IS DISTINCT FROM OLD.signature_data;END IF;
 IF (completing OR changed_signature) AND NOT private.valid_laundry_delivery_signature(NEW.signature_data) THEN
  RAISE EXCEPTION 'Colete a assinatura do cliente antes de finalizar. O quadro não pode ficar vazio.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_laundry_delivery_signature() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_signature_guard BEFORE INSERT OR UPDATE ON public.laundry_deliveries
 FOR EACH ROW EXECUTE FUNCTION private.guard_laundry_delivery_signature();

CREATE OR REPLACE FUNCTION private.audit_laundry_delivery_signature()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.signature_data IS NOT DISTINCT FROM OLD.signature_data THEN RETURN NEW;END IF;
 IF nullif(NEW.signature_data,'') IS NULL THEN RETURN NEW;END IF;
 INSERT INTO public.audit_events(actor_profile_id,organization_id,module,entity,entity_id,action,before_data,after_data,reason,source)
 VALUES(auth.uid(),'00000000-0000-0000-0000-000000000001','rouparia','laundry_deliveries',NEW.id::text,'assinatura',
  jsonb_build_object('signature_present',CASE WHEN TG_OP='INSERT' THEN false ELSE nullif(OLD.signature_data,'') IS NOT NULL END),
  jsonb_build_object('signature_present',true,'stored_in','signature_data','bytes',length(NEW.signature_data),'actor_kind',CASE WHEN auth.uid() IS NULL THEN 'manutencao' ELSE 'usuario' END),
  CASE WHEN auth.uid() IS NULL THEN 'Recuperação da assinatura já preservada na observação; conteúdo original mantido' ELSE 'Assinatura registrada na entrega' END,
  CASE WHEN auth.uid() IS NULL THEN 'migracao' ELSE 'portal' END);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.audit_laundry_delivery_signature() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_signature_audit AFTER INSERT OR UPDATE ON public.laundry_deliveries
 FOR EACH ROW EXECUTE FUNCTION private.audit_laundry_delivery_signature();
