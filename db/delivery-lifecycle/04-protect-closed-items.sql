-- Keep stale browser sessions from modifying the quantities of an already closed route.
CREATE OR REPLACE FUNCTION private.guard_closed_laundry_delivery_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE parent_status text;parent_id uuid;
BEGIN
 parent_id:=CASE WHEN TG_OP='DELETE' THEN OLD.delivery_id ELSE NEW.delivery_id END;
 IF TG_OP='UPDATE' AND NEW.delivery_id IS DISTINCT FROM OLD.delivery_id THEN
  RAISE EXCEPTION 'O item não pode ser transferido para outra entrega.' USING ERRCODE='23514';
 END IF;
 SELECT status INTO parent_status FROM public.laundry_deliveries WHERE id=parent_id FOR UPDATE;
 IF parent_status IN ('CONCLUIDO','CONCLUIDO_COM_FALHA','NAO_HOUVE_ENTREGA','NAO_ENTREGUE','NAO_REALIZADA','CANCELADO') THEN
  RAISE EXCEPTION 'Esta rota já foi encerrada. As quantidades permanecem no histórico.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD;ELSE RETURN NEW;END IF;
END $$;
REVOKE ALL ON FUNCTION private.guard_closed_laundry_delivery_items() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER delivery_items_closed_guard BEFORE INSERT OR UPDATE OR DELETE ON public.laundry_delivery_items
 FOR EACH ROW EXECUTE FUNCTION private.guard_closed_laundry_delivery_items();
