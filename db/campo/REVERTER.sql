-- Reversão operacional: preserva lançamentos, fotos, assinaturas e histórico.
-- Reverter também o commit do app pelo GitHub, sem reset destrutivo.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$BEGIN IF (pg_control_system()).system_identifier::text<>'7678069749886157684' THEN RAISE EXCEPTION 'Somente produção autorizada';END IF;END$$;
DROP TRIGGER IF EXISTS campo_delivery_created ON public.laundry_deliveries;
DROP TRIGGER IF EXISTS campo_collection_created ON public.laundry_collection_runs_v2;
DROP POLICY IF EXISTS campo_owner_limit ON public.laundry_deliveries;
DROP POLICY IF EXISTS campo_owner_limit ON public.laundry_delivery_items;
DROP POLICY IF EXISTS campo_owner_limit ON public.laundry_collection_runs_v2;
DROP POLICY IF EXISTS campo_owner_limit ON public.laundry_collection_bags_v2;
REVOKE ALL ON FUNCTION public.campo_bootstrap(date),public.campo_submit(uuid,uuid,text,timestamptz,jsonb),public.campo_manage(text,jsonb) FROM PUBLIC,anon,authenticated;
-- Não apaga tabelas, objetos do Storage, operadores nem registros já recebidos.
COMMIT;
