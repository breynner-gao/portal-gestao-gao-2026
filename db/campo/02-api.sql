DO $$BEGIN IF (pg_control_system()).system_identifier::text<>'7678069749886157684' THEN RAISE EXCEPTION 'Somente produção autorizada';END IF;END$$;
CREATE FUNCTION private.campo_bootstrap(p_day date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE tasks jsonb; who jsonb;BEGIN
 IF NOT private.campo_worker() AND NOT private.campo_manager() THEN RAISE EXCEPTION 'Acesso ao Campo não habilitado.' USING ERRCODE='42501';END IF;
 IF p_day NOT BETWEEN (now() AT TIME ZONE 'America/Sao_Paulo')::date-7 AND (now() AT TIME ZONE 'America/Sao_Paulo')::date+1 THEN RAISE EXCEPTION 'Data fora do período permitido';END IF;
 SELECT jsonb_build_object('id',p.id,'name',p.full_name,'role',coalesce(o.role,'Gestor'),'manager',private.campo_manager()) INTO who FROM public.profiles p LEFT JOIN public.campo_operators o ON o.profile_id=p.id WHERE p.id=auth.uid();
 SELECT coalesce(jsonb_agg(x),'[]') INTO tasks FROM (
 SELECT t.id,t.profile_id,t.kind,t.service_date,t.client_id,c.name client,t.sector_id,s.name sector,
 coalesce(d.status,r.status) status,coalesce(d.started_at,r.started_at) started_at,coalesce(d.completed_at,r.completed_at) completed_at,
 coalesce(d.updated_at,r.updated_at) revision,coalesce(d.timing_pending,r.timing_pending,false) timing_pending,
 CASE WHEN t.kind='delivery' THEN ds.scheduled_time ELSE coalesce(cs.scheduled_start,cs.scheduled_time) END window_start,
 CASE WHEN t.kind='delivery' THEN ds.window_end ELSE cs.scheduled_end END window_end,
 coalesce(ds.shift,cs.shift) shift,
 coalesce((SELECT jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',p.name,'par',i.quantity) ORDER BY p.name) FROM public.laundry_delivery_schedule_items i JOIN public.laundry_products p ON p.id=i.product_id WHERE i.schedule_id=d.schedule_id),'[]') items,
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'weight',b.weight_kg,'occurred_at',b.created_at) ORDER BY b.created_at DESC) FROM public.laundry_collection_bags_v2 b WHERE b.run_id=r.id),'[]') bags
 FROM public.campo_tasks t JOIN public.laundry_clients c ON c.id=t.client_id JOIN public.laundry_sectors s ON s.id=t.sector_id
 LEFT JOIN public.laundry_deliveries d ON d.id=t.delivery_id LEFT JOIN public.laundry_collection_runs_v2 r ON r.id=t.collection_id
 LEFT JOIN public.laundry_delivery_schedules ds ON ds.id=d.schedule_id LEFT JOIN public.laundry_collection_schedules_v2 cs ON cs.id=r.schedule_id
 WHERE t.service_date=p_day AND (t.profile_id=auth.uid() OR private.campo_manager()) ORDER BY window_start,s.name
 ) x;
 RETURN jsonb_build_object('user',who,'tasks',tasks,'catalog',(SELECT coalesce(jsonb_agg(c ORDER BY kind,sort_order),'[]') FROM public.campo_catalog c WHERE active),'server_time',now());
END$$;
CREATE FUNCTION public.campo_bootstrap(p_day date) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.campo_bootstrap(p_day)$$;

CREATE FUNCTION private.campo_submit(p_operation_id uuid,p_task_id uuid,p_action text,p_occurred_at timestamptz,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.campo_tasks; prev public.campo_submissions; d public.laundry_deliveries; r public.laundry_collection_runs_v2;
 result jsonb; source_status text; v jsonb; n integer; i record; start_time timestamptz; cat text; occurrence_id uuid; stock integer; delivered integer; photo text;
BEGIN
 IF auth.uid() IS NULL OR NOT private.campo_owns(p_task_id) THEN RAISE EXCEPTION 'Esta tarefa não é sua ou seu acesso foi desativado.' USING ERRCODE='42501';END IF;
 IF p_action NOT IN('start','delivery','not_delivered','collection','occurrence') OR p_operation_id IS NULL OR p_occurred_at IS NULL OR p_payload IS NULL THEN RAISE EXCEPTION 'Envio inválido';END IF;
 IF octet_length(p_payload::text)>4000000 THEN RAISE EXCEPTION 'Registro muito grande';END IF;
 SELECT * INTO t FROM public.campo_tasks WHERE id=p_task_id FOR UPDATE;
 SELECT * INTO prev FROM public.campo_submissions WHERE operation_id=p_operation_id;
 IF FOUND THEN
  IF (prev.profile_id,prev.task_id,prev.action,prev.occurred_at,prev.payload) IS DISTINCT FROM(auth.uid(),p_task_id,p_action,p_occurred_at,p_payload) THEN RAISE EXCEPTION 'Identificador de envio já utilizado com conteúdo diferente.' USING ERRCODE='23505';END IF;
  RETURN prev.result;
 END IF;
 IF p_occurred_at>now()+interval '5 minutes' OR (p_occurred_at AT TIME ZONE 'America/Sao_Paulo')::date<>t.service_date THEN RAISE EXCEPTION 'Confira a data e hora do aparelho: diferente do dia da tarefa.';END IF;
 IF t.delivery_id IS NOT NULL THEN SELECT * INTO d FROM public.laundry_deliveries WHERE id=t.delivery_id FOR UPDATE;source_status:=d.status;ELSE SELECT * INTO r FROM public.laundry_collection_runs_v2 WHERE id=t.collection_id FOR UPDATE;source_status:=r.status;END IF;
 IF p_action<>'occurrence' AND (source_status NOT IN('PENDENTE','EM_ATENDIMENTO','EM_COLETA') OR (p_payload->>'revision' IS NOT NULL AND p_action<>'start' AND coalesce(d.updated_at,r.updated_at)>(p_payload->>'revision')::timestamptz AND NOT EXISTS(SELECT 1 FROM public.campo_submissions s WHERE s.task_id=t.id AND s.profile_id=auth.uid() AND s.action='start' AND s.result->>'revision'=coalesce(d.updated_at,r.updated_at)::text))) THEN
  result:=jsonb_build_object('status','review','message','A tarefa mudou no portal. Lançamento preservado para revisão do supervisor.');
  INSERT INTO public.campo_submissions VALUES(p_operation_id,t.id,auth.uid(),p_action,p_occurred_at,now(),p_payload,result);
  INSERT INTO public.campo_reviews(operation_id,task_id,reason) VALUES(p_operation_id,t.id,'Conflito com o estado atual: '||source_status);
  INSERT INTO public.audit_events(actor_profile_id,module,entity,entity_id,action,after_data,reason,source,correlation_id) VALUES(auth.uid(),'rouparia','campo_reviews',t.id::text,'conflito',result,'Envio offline preservado sem alterar o lançamento existente','portal',p_operation_id);
  RETURN result;
 END IF;
 IF p_action='start' THEN
  IF t.kind='delivery' AND d.status='PENDENTE' THEN UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO',started_at=p_occurred_at WHERE id=d.id;
  ELSIF t.kind='collection' AND r.status='PENDENTE' THEN UPDATE public.laundry_collection_runs_v2 SET status='EM_COLETA',started_at=p_occurred_at WHERE id=r.id;END IF;
 ELSIF p_action='delivery' THEN
  IF t.kind<>'delivery' THEN RAISE EXCEPTION 'Esta tarefa não é uma entrega';END IF;
  IF nullif(trim(p_payload->>'receiver'),'') IS NULL OR length(p_payload->>'receiver')>150 THEN RAISE EXCEPTION 'Informe quem recebeu';END IF;
  IF NOT private.valid_laundry_delivery_signature(p_payload->>'signature') THEN RAISE EXCEPTION 'Colete a assinatura antes de finalizar';END IF;
  start_time:=coalesce(d.started_at,(p_payload->>'started_at')::timestamptz,p_occurred_at);
  IF start_time>p_occurred_at THEN RAISE EXCEPTION 'A conclusão é anterior ao início';END IF;
  IF d.status='PENDENTE' THEN UPDATE public.laundry_deliveries SET status='EM_ATENDIMENTO',started_at=start_time WHERE id=d.id;END IF;
  IF jsonb_typeof(p_payload->'items')<>'array' OR jsonb_array_length(p_payload->'items')<>(SELECT count(*) FROM public.laundry_delivery_schedule_items WHERE schedule_id=d.schedule_id) OR jsonb_array_length(p_payload->'items')=0 THEN RAISE EXCEPTION 'Confira as peças da programação';END IF;
  IF (SELECT count(distinct x->>'product_id') FROM jsonb_array_elements(p_payload->'items')x)<>jsonb_array_length(p_payload->'items') THEN RAISE EXCEPTION 'Peça repetida';END IF;
  FOR i IN SELECT x.product_id,x.quantity FROM public.laundry_delivery_schedule_items x WHERE schedule_id=d.schedule_id LOOP
   SELECT x INTO v FROM jsonb_array_elements(p_payload->'items') x WHERE x->>'product_id'=i.product_id::text;
   IF v IS NULL OR (v->>'stock') !~ '^\d+$' OR (v->>'delivered') !~ '^\d+$' THEN RAISE EXCEPTION 'Preencha as quantidades inteiras de todas as peças';END IF;
   stock:=(v->>'stock')::integer;delivered:=(v->>'delivered')::integer;
   IF stock>100000 OR delivered>100000 THEN RAISE EXCEPTION 'Quantidade fora do limite';END IF;
   UPDATE public.laundry_delivery_items SET planned_quantity=i.quantity,delivered_quantity=delivered WHERE delivery_id=d.id AND product_id=i.product_id;
   IF NOT FOUND THEN INSERT INTO public.laundry_delivery_items(delivery_id,product_id,planned_quantity,delivered_quantity) VALUES(d.id,i.product_id,i.quantity,delivered);END IF;
   INSERT INTO public.campo_delivery_stock VALUES(d.id,i.product_id,stock) ON CONFLICT(delivery_id,product_id) DO UPDATE SET stock=excluded.stock;
  END LOOP;
  UPDATE public.laundry_deliveries SET status='CONCLUIDO',completed_at=p_occurred_at,receiver_name=trim(p_payload->>'receiver'),signature_data=p_payload->>'signature',
   observation=concat_ws(E'\n',nullif(observation,''),'Registrada no GAO no Campo; estoque no setor e fotos vinculados ao envio.') WHERE id=d.id;
 ELSIF p_action='not_delivered' THEN
  IF t.kind<>'delivery' THEN RAISE EXCEPTION 'Esta tarefa não é uma entrega';END IF;
  SELECT label INTO cat FROM public.campo_catalog WHERE id=(p_payload->>'reason_id')::uuid AND kind='reason' AND active;
  IF cat IS NULL THEN RAISE EXCEPTION 'Selecione um motivo válido';END IF;
  UPDATE public.laundry_deliveries SET status='NAO_ENTREGUE',closure_reason=cat||CASE WHEN nullif(trim(p_payload->>'notes'),'') IS NOT NULL THEN ' — '||left(p_payload->>'notes',1500) ELSE '' END,completed_at=p_occurred_at WHERE id=d.id;
 ELSIF p_action='collection' THEN
  IF t.kind<>'collection' THEN RAISE EXCEPTION 'Esta tarefa não é uma coleta';END IF;
  IF jsonb_typeof(p_payload->'bags')<>'array' OR jsonb_array_length(p_payload->'bags')=0 THEN RAISE EXCEPTION 'Adicione ao menos um saco';END IF;
  start_time:=coalesce(r.started_at,(p_payload->>'started_at')::timestamptz,p_occurred_at);
  IF start_time>p_occurred_at THEN RAISE EXCEPTION 'A conclusão é anterior ao início';END IF;
  IF r.status='PENDENTE' THEN UPDATE public.laundry_collection_runs_v2 SET status='EM_COLETA',started_at=start_time WHERE id=r.id;END IF;
  SELECT coalesce(max(bag_number),0) INTO n FROM public.laundry_collection_bags_v2 WHERE run_id=r.id;
  FOR v IN SELECT x FROM jsonb_array_elements(p_payload->'bags')x LOOP
   IF (v->>'weight')::numeric<=0 OR (v->>'weight')::numeric>500 OR (v->>'weight')::numeric='NaN'::numeric OR (v->>'occurred_at')::timestamptz>p_occurred_at THEN RAISE EXCEPTION 'Peso ou horário de saco inválido';END IF;
   IF (v->>'occurred_at')::timestamptz IS NULL OR (v->>'weight') IS NULL THEN RAISE EXCEPTION 'Peso e hora obrigatórios';END IF;
   n:=n+1;INSERT INTO public.laundry_collection_bags_v2(id,run_id,client_id,sector_id,bag_number,weight_kg,created_at) VALUES((v->>'id')::uuid,r.id,r.client_id,r.sector_id,n,round((v->>'weight')::numeric,3),(v->>'occurred_at')::timestamptz);
  END LOOP;
  UPDATE public.laundry_collection_runs_v2 SET status='CONCLUIDA',outcome='COLETA',completed_at=p_occurred_at,updated_at=now() WHERE id=r.id;
 ELSIF p_action='occurrence' THEN
  SELECT label INTO cat FROM public.campo_catalog WHERE id=(p_payload->>'type_id')::uuid AND kind='occurrence' AND active;
  IF cat IS NULL OR (p_payload->>'quantity') !~ '^\d+$' OR (p_payload->>'quantity')::integer NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Confira o tipo e a quantidade';END IF;
  INSERT INTO public.quality_occurrences(occurrence_date,occurrence_time,client_id,damage_type,description,status,source_type,source_id,created_by)
   VALUES(t.service_date,(p_occurred_at AT TIME ZONE 'America/Sao_Paulo')::time,t.client_id,cat,t.kind||' · '||(SELECT name FROM public.laundry_sectors WHERE id=t.sector_id)||' · '||(p_payload->>'quantity')||' peça(s). '||left(coalesce(p_payload->>'notes',''),1500),'AGUARDANDO_ANALISE','ROUPARIA',t.id,auth.uid()) RETURNING id INTO occurrence_id;
 END IF;
 result:=jsonb_build_object('status','sent','operation_id',p_operation_id,'occurrence_id',occurrence_id,'revision',CASE WHEN t.kind='delivery' THEN (SELECT updated_at::text FROM public.laundry_deliveries WHERE id=t.delivery_id) ELSE (SELECT updated_at::text FROM public.laundry_collection_runs_v2 WHERE id=t.collection_id) END);
 INSERT INTO public.campo_submissions VALUES(p_operation_id,t.id,auth.uid(),p_action,p_occurred_at,now(),p_payload,result);
 FOR photo IN SELECT jsonb_array_elements_text(coalesce(p_payload->'photos','[]')) LOOP
  IF split_part(photo,'/',1)<>auth.uid()::text OR split_part(photo,'/',2)<>t.id::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='campo-evidence' AND name=photo) THEN RAISE EXCEPTION 'Foto não vinculada à sua tarefa';END IF;
  INSERT INTO public.campo_photos(task_id,operation_id,path,created_by,occurred_at) VALUES(t.id,p_operation_id,photo,auth.uid(),p_occurred_at);
 END LOOP;
 INSERT INTO public.audit_events(actor_profile_id,module,entity,entity_id,action,after_data,reason,source,correlation_id)
 VALUES(auth.uid(),'rouparia','campo_tasks',t.id::text,p_action,jsonb_build_object('occurred_at',p_occurred_at,'received_at',now(),'operation_id',p_operation_id,'signature_present',p_payload ? 'signature'),'Lançamento autenticado; hora do fato preservada','portal',p_operation_id);
 RETURN result;
END$$;
CREATE FUNCTION public.campo_submit(p_operation_id uuid,p_task_id uuid,p_action text,p_occurred_at timestamptz,p_payload jsonb) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.campo_submit(p_operation_id,p_task_id,p_action,p_occurred_at,p_payload)$$;

CREATE FUNCTION private.campo_manage(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE before_row jsonb; after_row jsonb; sid uuid; pid uuid; v_kind text; cid uuid;BEGIN
 IF NOT private.campo_manager() THEN RAISE EXCEPTION 'Somente a gestão autorizada pode configurar o Campo' USING ERRCODE='42501';END IF;
 IF p_action='catalog' THEN
  IF p_data->>'id' IS NOT NULL THEN SELECT to_jsonb(c) INTO before_row FROM public.campo_catalog c WHERE id=(p_data->>'id')::uuid FOR UPDATE;
   UPDATE public.campo_catalog SET label=p_data->>'label',active=(p_data->>'active')::boolean WHERE id=(p_data->>'id')::uuid RETURNING to_jsonb(campo_catalog) INTO after_row;
  ELSE INSERT INTO public.campo_catalog(kind,label,sort_order) VALUES(p_data->>'kind',p_data->>'label',99) RETURNING to_jsonb(campo_catalog) INTO after_row;END IF;
 ELSIF p_action='assign' THEN
  sid:=(p_data->>'schedule_id')::uuid;pid:=(p_data->>'profile_id')::uuid;v_kind:=p_data->>'kind';
  IF NOT EXISTS(SELECT 1 FROM public.campo_operators o JOIN public.profiles p ON p.id=o.profile_id WHERE o.profile_id=pid AND p.active AND o.active AND ((v_kind='delivery' AND o.role='Entregador') OR (v_kind='collection' AND o.role='Coletador'))) THEN RAISE EXCEPTION 'Papel incompatível com a tarefa';END IF;
  IF v_kind='delivery' THEN SELECT u.client_id INTO cid FROM public.laundry_delivery_schedules d JOIN public.laundry_sectors s ON s.id=d.sector_id JOIN public.laundry_units u ON u.id=s.unit_id WHERE d.id=sid AND d.active;
  ELSE SELECT client_id INTO cid FROM public.laundry_collection_schedules_v2 WHERE id=sid AND active;END IF;
  IF cid IS NULL OR NOT public.gao_can_access_laundry_client(cid) OR NOT EXISTS(SELECT 1 FROM public.laundry_clients c WHERE c.id=cid AND c.code='01') OR NOT EXISTS(SELECT 1 FROM public.memberships m JOIN public.gao_membership_scope sc ON sc.membership_id=m.id WHERE m.profile_id=pid AND m.active AND (sc.all_clients OR cid=ANY(sc.client_ids))) THEN RAISE EXCEPTION 'Programação fora do piloto UNIMED ou do acesso do profissional';END IF;
  SELECT to_jsonb(a) INTO before_row FROM public.campo_assignments a WHERE a.kind=v_kind AND a.schedule_id=sid;
  IF EXISTS(SELECT 1 FROM public.campo_tasks t LEFT JOIN public.laundry_deliveries d ON d.id=t.delivery_id LEFT JOIN public.laundry_collection_runs_v2 r ON r.id=t.collection_id WHERE ((d.schedule_id=sid AND v_kind='delivery') OR(r.schedule_id=sid AND v_kind='collection')) AND t.service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date AND t.profile_id<>pid AND coalesce(d.status,r.status) NOT IN('PENDENTE')) THEN RAISE EXCEPTION 'Há tarefa iniciada. Preserve a atribuição até concluir.';END IF;
  INSERT INTO public.campo_assignments(profile_id,kind,schedule_id) VALUES(pid,v_kind,sid) ON CONFLICT(kind,schedule_id) DO UPDATE SET profile_id=excluded.profile_id,active=true RETURNING to_jsonb(campo_assignments) INTO after_row;
  UPDATE public.campo_tasks t SET profile_id=pid FROM public.laundry_deliveries d WHERE t.delivery_id=d.id AND v_kind='delivery' AND d.schedule_id=sid AND d.status='PENDENTE' AND t.service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
  UPDATE public.campo_tasks t SET profile_id=pid FROM public.laundry_collection_runs_v2 r WHERE t.collection_id=r.id AND v_kind='collection' AND r.schedule_id=sid AND r.status='PENDENTE' AND t.service_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
  PERFORM private.campo_materialize();
 ELSIF p_action<>'read' THEN RAISE EXCEPTION 'Ação desconhecida';END IF;
 IF p_action<>'read' THEN INSERT INTO public.audit_events(actor_profile_id,module,entity,entity_id,action,before_data,after_data,reason,source) VALUES(auth.uid(),'rouparia','campo_config',coalesce(after_row->>'id','config'),p_action,before_row,after_row,'Configuração do piloto GAO no Campo','portal');END IF;
 RETURN jsonb_build_object('catalog',(SELECT coalesce(jsonb_agg(c ORDER BY c.kind,sort_order),'[]') FROM public.campo_catalog c),
 'operators',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',o.profile_id,'name',p.full_name,'role',o.role,'username',p.username)),'[]') FROM public.campo_operators o JOIN public.profiles p ON p.id=o.profile_id WHERE o.active),
 'assignments',(SELECT coalesce(jsonb_agg(a),'[]') FROM public.campo_assignments a),
 'schedules',(SELECT coalesce(jsonb_agg(x),'[]') FROM (
 SELECT ds.id,'delivery' kind,c.name client,s.name sector,ds.weekday,ds.shift,ds.scheduled_time::text starts FROM public.laundry_delivery_schedules ds JOIN public.laundry_sectors s ON s.id=ds.sector_id JOIN public.laundry_units u ON u.id=s.unit_id JOIN public.laundry_clients c ON c.id=u.client_id WHERE ds.active AND c.code='01' AND public.gao_can_access_laundry_client(c.id)
 UNION ALL SELECT cs.id,'collection',c.name,s.name,cs.weekday,cs.shift,coalesce(cs.scheduled_start,cs.scheduled_time)::text FROM public.laundry_collection_schedules_v2 cs JOIN public.laundry_sectors s ON s.id=cs.sector_id JOIN public.laundry_clients c ON c.id=cs.client_id WHERE cs.active AND c.code='01' AND public.gao_can_access_laundry_client(c.id))x),
 'reviews',(SELECT coalesce(jsonb_agg(jsonb_build_object('operation_id',r.operation_id,'reason',r.reason,'created_at',r.created_at,'status',r.status,'operator',p.full_name,'sector',s.name)),'[]') FROM public.campo_reviews r JOIN public.campo_tasks t ON t.id=r.task_id JOIN public.profiles p ON p.id=t.profile_id JOIN public.laundry_sectors s ON s.id=t.sector_id WHERE public.gao_can_access_laundry_client(t.client_id)));
END$$;
CREATE FUNCTION public.campo_manage(p_action text,p_data jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$SELECT private.campo_manage(p_action,p_data)$$;
REVOKE ALL ON FUNCTION private.campo_bootstrap(date),private.campo_submit(uuid,uuid,text,timestamptz,jsonb),private.campo_manage(text,jsonb),public.campo_bootstrap(date),public.campo_submit(uuid,uuid,text,timestamptz,jsonb),public.campo_manage(text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.campo_bootstrap(date),private.campo_submit(uuid,uuid,text,timestamptz,jsonb),private.campo_manage(text,jsonb),public.campo_bootstrap(date),public.campo_submit(uuid,uuid,text,timestamptz,jsonb),public.campo_manage(text,jsonb) TO authenticated;
