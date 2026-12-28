CREATE OR REPLACE FUNCTION public.laundry_review_access() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.gao_my_laundry_scope() s WHERE private.can_review_laundry_client(s.client_id));
$$;
REVOKE ALL ON FUNCTION public.laundry_review_access() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.laundry_review_access() TO authenticated;
