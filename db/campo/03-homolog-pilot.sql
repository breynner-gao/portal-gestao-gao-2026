DO $$BEGIN IF (pg_control_system()).system_identifier::text<>'7720369675150186069' THEN RAISE EXCEPTION 'Somente homologação';END IF;END$$;
-- Contas sem senha: o responsável define pelo painel do Supabase. Não enviar e-mails.
DO $$DECLARE v record; uid uuid; org uuid; ar uuid; cid uuid; mid uuid;BEGIN
 SELECT id INTO org FROM public.organizations WHERE kind='gao' AND active ORDER BY created_at LIMIT 1;
 SELECT id INTO cid FROM public.laundry_clients WHERE code='01' AND active;
 IF org IS NULL OR cid IS NULL THEN RAISE EXCEPTION 'Organização ou cliente do piloto ausente';END IF;
 FOR v IN SELECT * FROM (VALUES('homolog.campo.entrega1','Entregador','Campo · Entregador 1'),('homolog.campo.entrega2','Entregador','Campo · Entregador 2'),('homolog.campo.coleta1','Coletador','Campo · Coletador 1'))x(username,role_name,full_name) LOOP
  SELECT id INTO uid FROM auth.users WHERE email=v.username||'@homolog.gao.test';
  IF uid IS NOT NULL THEN RAISE EXCEPTION 'Conta de piloto já existe. Não sobrescrever';END IF;
  uid:=gen_random_uuid();
  INSERT INTO auth.users(id,instance_id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,is_sso_user,is_anonymous)
  VALUES(uid,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',v.username||'@homolog.gao.test',now(),jsonb_build_object('provider','email','providers',jsonb_build_array('email'),'test_role',v.role_name,'homologation',true),'{}',now(),now(),false,false);
  INSERT INTO auth.identities(id,provider_id,user_id,identity_data,provider,created_at,updated_at) VALUES(gen_random_uuid(),uid::text,uid,jsonb_build_object('sub',uid::text,'email',v.username||'@homolog.gao.test','email_verified',true),'email',now(),now());
  INSERT INTO public.profiles(id,full_name,active,username,email) VALUES(uid,v.full_name,true,v.username,v.username||'@homolog.gao.test');
  SELECT id INTO ar FROM public.access_roles WHERE organization_id=org AND name=v.role_name LIMIT 1;
  INSERT INTO public.memberships(profile_id,organization_id,role_name,active,all_units,access_role_id) VALUES(uid,org,v.role_name,true,true,ar) RETURNING id INTO mid;
  INSERT INTO public.gao_membership_scope(membership_id,all_clients,client_ids) VALUES(mid,false,ARRAY[cid]);
  INSERT INTO public.campo_operators(profile_id,role) VALUES(uid,v.role_name);
 END LOOP;
 -- Mesmo responsável por setor em todos os dias/turnos. A divisão é apenas do piloto.
 INSERT INTO public.campo_assignments(profile_id,kind,schedule_id)
 SELECT p.id,'delivery',x.id FROM (
 SELECT ds.id,mod(dense_rank() OVER(ORDER BY ds.sector_id)-1,2)+1 slot FROM public.laundry_delivery_schedules ds
 JOIN public.laundry_sectors s ON s.id=ds.sector_id JOIN public.laundry_units u ON u.id=s.unit_id WHERE u.client_id=cid AND ds.active)x
 JOIN public.profiles p ON p.username='homolog.campo.entrega'||x.slot;
 INSERT INTO public.campo_assignments(profile_id,kind,schedule_id)
 SELECT p.id,'collection',s.id FROM public.laundry_collection_schedules_v2 s CROSS JOIN public.profiles p WHERE s.client_id=cid AND s.active AND p.username='homolog.campo.coleta1';
 PERFORM private.campo_materialize();
END$$;
