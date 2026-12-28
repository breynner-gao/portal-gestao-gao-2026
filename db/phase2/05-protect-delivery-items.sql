CREATE OR REPLACE FUNCTION private.guard_delivery_items_in_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rid uuid;route_status text;
BEGIN
 FOR rid IN SELECT DISTINCT x FROM unnest(CASE WHEN TG_OP='INSERT' THEN ARRAY[NEW.delivery_id] WHEN TG_OP='DELETE' THEN ARRAY[OLD.delivery_id] ELSE ARRAY[OLD.delivery_id,NEW.delivery_id] END)x LOOP
  SELECT status INTO route_status FROM public.laundry_deliveries WHERE id=rid FOR SHARE;
  IF route_status IN('PENDENTE_REVISAO','NAO_REALIZADA') THEN RAISE EXCEPTION 'A entrega depende de revisão do supervisor. As quantidades foram preservadas.' USING ERRCODE='23514';END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END$$;
REVOKE ALL ON FUNCTION private.guard_delivery_items_in_review() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_items_review_guard BEFORE INSERT OR UPDATE OR DELETE ON public.laundry_delivery_items FOR EACH ROW EXECUTE FUNCTION private.guard_delivery_items_in_review();
