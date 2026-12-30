-- Piloto: executar somente em homologação. Nenhuma rotina de produção é substituída.
DO $$BEGIN IF (pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Somente homologação';END IF;END$$;
CREATE TABLE public.campo_operators (
 profile_id uuid PRIMARY KEY REFERENCES public.profiles(id),
 role text NOT NULL CHECK(role IN('Entregador','Coletador')), active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.campo_assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES public.campo_operators(profile_id),
 kind text NOT NULL CHECK(kind IN('delivery','collection')), schedule_id uuid NOT NULL,
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kind,schedule_id)
);
CREATE TABLE public.campo_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), profile_id uuid NOT NULL REFERENCES public.campo_operators(profile_id),
 kind text NOT NULL CHECK(kind IN('delivery','collection')), client_id uuid NOT NULL REFERENCES public.laundry_clients(id),
 sector_id uuid NOT NULL REFERENCES public.laundry_sectors(id), service_date date NOT NULL,
 delivery_id uuid UNIQUE REFERENCES public.laundry_deliveries(id), collection_id uuid UNIQUE REFERENCES public.laundry_collection_runs_v2(id),
 CHECK((kind='delivery' AND delivery_id IS NOT NULL AND collection_id IS NULL) OR (kind='collection' AND collection_id IS NOT NULL AND delivery_id IS NULL))
);
CREATE INDEX campo_tasks_owner_day ON public.campo_tasks(profile_id,service_date);
CREATE TABLE public.campo_catalog (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL CHECK(kind IN('reason','occurrence')),
 label text NOT NULL CHECK(length(trim(label)) BETWEEN 2 AND 150), sort_order integer NOT NULL DEFAULT 0,
 active boolean NOT NULL DEFAULT true, UNIQUE(kind,label)
);
INSERT INTO public.campo_catalog(kind,label,sort_order) SELECT 'reason',v,n FROM unnest(ARRAY['Setor fechado ou sem responsável','Sem acesso ao setor','Falta de roupa limpa','Setor recusou','Remanejada pelo supervisor','Outro']) WITH ORDINALITY a(v,n);
INSERT INTO public.campo_catalog(kind,label,sort_order) SELECT 'occurrence',v,n FROM unnest(ARRAY['Peça danificada','Peça manchada','Falta de peças','Peça de outro cliente','Divergência de quantidade','Reclamação do setor','Outro']) WITH ORDINALITY a(v,n);
CREATE TABLE public.campo_submissions (
 operation_id uuid PRIMARY KEY, task_id uuid NOT NULL REFERENCES public.campo_tasks(id), profile_id uuid NOT NULL REFERENCES public.profiles(id),
 action text NOT NULL, occurred_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL, result jsonb NOT NULL
);
CREATE TABLE public.campo_reviews (
 operation_id uuid PRIMARY KEY REFERENCES public.campo_submissions(operation_id) DEFERRABLE INITIALLY DEFERRED,
 task_id uuid NOT NULL REFERENCES public.campo_tasks(id), reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'ABERTA' CHECK(status IN('ABERTA','RESOLVIDA')), resolved_by uuid REFERENCES public.profiles(id), resolved_at timestamptz, resolution text
);
CREATE TABLE public.campo_delivery_stock (
 delivery_id uuid NOT NULL REFERENCES public.laundry_deliveries(id), product_id uuid NOT NULL REFERENCES public.laundry_products(id),
 stock integer NOT NULL CHECK(stock>=0), PRIMARY KEY(delivery_id,product_id)
);
CREATE TABLE public.campo_photos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid NOT NULL REFERENCES public.campo_tasks(id),
 operation_id uuid NOT NULL REFERENCES public.campo_submissions(operation_id), path text NOT NULL UNIQUE,
 created_by uuid NOT NULL REFERENCES public.profiles(id), occurred_at timestamptz NOT NULL
);

CREATE FUNCTION private.campo_manager() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.memberships m JOIN public.profiles p ON p.id=m.profile_id
 JOIN public.organizations o ON o.id=m.organization_id LEFT JOIN public.access_roles a ON a.id=m.access_role_id
 WHERE m.profile_id=auth.uid() AND p.active AND m.active AND o.active AND o.kind='gao'
 AND coalesce(a.name,m.role_name) IN('Administrador Geral','Administrador','Gestor','Gestor de Rouparia','Logística/Rouparia'));
$$;
CREATE FUNCTION private.campo_worker() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT 1 FROM public.campo_operators o JOIN public.profiles p ON p.id=o.profile_id
 JOIN public.memberships m ON m.profile_id=p.id JOIN public.organizations org ON org.id=m.organization_id LEFT JOIN public.access_roles a ON a.id=m.access_role_id
 WHERE o.profile_id=auth.uid() AND o.active AND p.active AND m.active AND org.active AND org.kind='gao' AND coalesce(a.name,m.role_name)=o.role);
$$;
CREATE FUNCTION private.campo_owns(p_task uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT private.campo_worker() AND EXISTS(SELECT 1 FROM public.campo_tasks t WHERE t.id=p_task AND t.profile_id=auth.uid() AND public.gao_can_access_laundry_client(t.client_id));
$$;
CREATE FUNCTION private.campo_delivery_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.campo_operators WHERE profile_id=auth.uid()) OR private.campo_manager()
 OR (private.campo_worker() AND EXISTS(SELECT 1 FROM public.campo_tasks t WHERE t.delivery_id=p_id AND t.profile_id=auth.uid()));
$$;
CREATE FUNCTION private.campo_collection_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT EXISTS(SELECT 1 FROM public.campo_operators WHERE profile_id=auth.uid()) OR private.campo_manager()
 OR (private.campo_worker() AND EXISTS(SELECT 1 FROM public.campo_tasks t WHERE t.collection_id=p_id AND t.profile_id=auth.uid()));
$$;
REVOKE ALL ON FUNCTION private.campo_manager(),private.campo_worker(),private.campo_owns(uuid),private.campo_delivery_access(uuid),private.campo_collection_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.campo_manager(),private.campo_worker(),private.campo_owns(uuid),private.campo_delivery_access(uuid),private.campo_collection_access(uuid) TO authenticated;

DO $$DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['campo_operators','campo_assignments','campo_tasks','campo_catalog','campo_submissions','campo_reviews','campo_delivery_stock','campo_photos'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM anon,authenticated',t);
 EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
 EXECUTE format('CREATE POLICY campo_manager_read ON public.%I FOR SELECT TO authenticated USING(private.campo_manager())',t);
 END LOOP;
END$$;
CREATE POLICY campo_own_operator ON public.campo_operators FOR SELECT TO authenticated USING(profile_id=auth.uid());
CREATE POLICY campo_own_tasks ON public.campo_tasks FOR SELECT TO authenticated USING(private.campo_owns(id));
CREATE POLICY campo_read_catalog ON public.campo_catalog FOR SELECT TO authenticated USING(private.campo_worker() AND active);
CREATE POLICY campo_own_submissions ON public.campo_submissions FOR SELECT TO authenticated USING(profile_id=auth.uid() AND private.campo_worker());
CREATE POLICY campo_own_photos ON public.campo_photos FOR SELECT TO authenticated USING(private.campo_owns(task_id));
-- Restrictive policies intersect the portal's existing permissive policies.
CREATE POLICY campo_owner_limit ON public.laundry_deliveries AS RESTRICTIVE FOR ALL TO authenticated USING(private.campo_delivery_access(id)) WITH CHECK(private.campo_delivery_access(id));
CREATE POLICY campo_owner_limit ON public.laundry_delivery_items AS RESTRICTIVE FOR ALL TO authenticated USING(private.campo_delivery_access(delivery_id)) WITH CHECK(private.campo_delivery_access(delivery_id));
CREATE POLICY campo_owner_limit ON public.laundry_collection_runs_v2 AS RESTRICTIVE FOR ALL TO authenticated USING(private.campo_collection_access(id)) WITH CHECK(private.campo_collection_access(id));
CREATE POLICY campo_owner_limit ON public.laundry_collection_bags_v2 AS RESTRICTIVE FOR ALL TO authenticated USING(private.campo_collection_access(run_id)) WITH CHECK(private.campo_collection_access(run_id));

CREATE FUNCTION private.campo_materialize() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 INSERT INTO public.campo_tasks(profile_id,kind,client_id,sector_id,service_date,delivery_id)
 SELECT a.profile_id,'delivery',u.client_id,d.sector_id,d.service_date,d.id FROM public.campo_assignments a
 JOIN public.campo_operators o ON o.profile_id=a.profile_id AND o.active
 JOIN public.laundry_deliveries d ON d.schedule_id=a.schedule_id
 JOIN public.laundry_sectors s ON s.id=d.sector_id JOIN public.laundry_units u ON u.id=s.unit_id
 WHERE a.active AND a.kind='delivery' AND d.service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
 ON CONFLICT(delivery_id) DO NOTHING;
 INSERT INTO public.campo_tasks(profile_id,kind,client_id,sector_id,service_date,collection_id)
 SELECT a.profile_id,'collection',d.client_id,d.sector_id,d.service_date,d.id FROM public.campo_assignments a
 JOIN public.campo_operators o ON o.profile_id=a.profile_id AND o.active
 JOIN public.laundry_collection_runs_v2 d ON d.schedule_id=a.schedule_id
 WHERE a.active AND a.kind='collection' AND d.service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
 ON CONFLICT(collection_id) DO NOTHING;
$$;
CREATE FUNCTION private.campo_route_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN PERFORM private.campo_materialize();RETURN NEW;END$$;
CREATE TRIGGER campo_delivery_created AFTER INSERT ON public.laundry_deliveries FOR EACH STATEMENT EXECUTE FUNCTION private.campo_route_created();
CREATE TRIGGER campo_collection_created AFTER INSERT ON public.laundry_collection_runs_v2 FOR EACH STATEMENT EXECUTE FUNCTION private.campo_route_created();
REVOKE ALL ON FUNCTION private.campo_materialize(),private.campo_route_created() FROM PUBLIC,anon,authenticated;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('campo-evidence','campo-evidence',false,5242880,ARRAY['image/jpeg','image/png','image/webp']);
CREATE POLICY campo_photo_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='campo-evidence' AND (private.campo_manager() OR (split_part(name,'/',1)=auth.uid()::text AND private.campo_owns(split_part(name,'/',2)::uuid))));
CREATE POLICY campo_photo_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='campo-evidence' AND split_part(name,'/',1)=auth.uid()::text AND private.campo_owns(split_part(name,'/',2)::uuid));
