-- Preserve the existing private bucket and old images/documents.
update storage.buckets set public=false,file_size_limit=10485760
where id='chemical-analysis-evidence';

create function public.chemical_analysis_attach_photo(p_sample uuid,p_id uuid,p_name text,p_path text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  sample public.chemical_analysis_samples;
  current_evidence public.chemical_analysis_evidence;
  object_metadata jsonb;
  image_type text;
  expected_extension text;
  actor uuid := auth.uid();
begin
  select * into sample from public.chemical_analysis_samples where id=p_sample for update;
  if actor is null or not found or sample.archived_at is not null or not (
    coalesce(private.chemical_analysis_allowed(sample.organization_id,sample.unit_id,array['production.analyses.manage']),false)
    or (sample.created_by=actor and coalesce(private.chemical_analysis_allowed(sample.organization_id,sample.unit_id,array['production.analyses.execute']),false))
  ) then raise exception 'A coleta não está disponível para anexar fotos.' using errcode='42501'; end if;
  if p_id is null or nullif(trim(p_name),'') is null or length(p_name)>255 or p_path is null then
    raise exception 'Nome ou vínculo da foto inválido.'; end if;

  select * into current_evidence from public.chemical_analysis_evidence where id=p_id;
  if found then
    if current_evidence.sample_id=p_sample and current_evidence.storage_path=p_path
       and current_evidence.created_by=actor then return p_id; end if;
    raise exception 'A foto já está vinculada a outro registro.';
  end if;

  select metadata into object_metadata from storage.objects
    where bucket_id='chemical-analysis-evidence' and name=p_path;
  if not found then raise exception 'O arquivo ainda não foi confirmado no armazenamento.'; end if;
  image_type:=object_metadata->>'mimetype';
  expected_extension:=case image_type when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
  if expected_extension is null or p_path<>sample.organization_id||'/'||sample.id||'/'||p_id||'.'||expected_extension
     or coalesce(object_metadata->>'size','') !~ '^[0-9]+$'
     or (object_metadata->>'size')::numeric not between 1 and 10485760 then
    raise exception 'Use JPG, PNG ou WebP de até 10 MB com vínculo à coleta.';
  end if;
  if (select count(*) from public.chemical_analysis_evidence where sample_id=p_sample
      and storage_path is not null and storage_path ~ '\.(jpg|jpeg|png|webp)$')>=8 then
    raise exception 'A coleta já tem oito fotos.';
  end if;
  insert into public.chemical_analysis_evidence(id,organization_id,unit_id,sample_id,name,storage_path,created_by)
    values(p_id,sample.organization_id,sample.unit_id,sample.id,trim(p_name),p_path,actor);
  return p_id;
end;
$$;

-- Operators may read photos in their own permitted scope. Pending objects are visible only
-- to managers or the author of the sample. Already linked legacy files remain available.
drop policy chemical_analysis_storage_read on storage.objects;
create policy chemical_analysis_storage_read on storage.objects for select to authenticated using (
 bucket_id='chemical-analysis-evidence' and exists (
   select 1 from public.chemical_analysis_samples s
   where s.organization_id::text=split_part(name,'/',1) and s.id::text=split_part(name,'/',2)
   and (exists(select 1 from public.chemical_analysis_evidence e where e.sample_id=s.id and e.storage_path=objects.name)
      or s.created_by=auth.uid()
      or private.chemical_analysis_allowed(s.organization_id,s.unit_id,array['production.analyses.manage']))
 )
);
revoke insert on public.chemical_analysis_evidence from authenticated;
revoke all on function public.chemical_analysis_attach_photo(uuid,uuid,text,text) from public,anon;
grant execute on function public.chemical_analysis_attach_photo(uuid,uuid,text,text) to authenticated;
