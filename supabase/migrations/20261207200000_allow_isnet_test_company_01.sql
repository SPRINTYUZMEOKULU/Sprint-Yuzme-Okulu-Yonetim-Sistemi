alter table public.isnet_esmm_sandbox_runs
  drop constraint isnet_esmm_sandbox_runs_test_company_code_check,
  add constraint isnet_esmm_sandbox_runs_test_company_code_check
    check (test_company_code in ('4810173324','1234567805','1234567801'));

create or replace function public.reserve_isnet_esmm_sandbox_auto_test(
 p_org uuid,p_actor uuid,p_test_company text,p_ettn uuid
) returns table(ok boolean,result_code text,run_id uuid,run_ettn uuid,run_external text)
language plpgsql security definer set search_path=public,pg_temp as $$
declare row public.isnet_esmm_sandbox_runs%rowtype;
begin
 if not exists(select 1 from public.profiles where id=p_actor and organization_id=p_org and role in('owner','admin') and is_active=true)
 then return query select false,'unauthorized'::text,null::uuid,null::uuid,null::text; return; end if;
 if p_test_company is null or p_test_company not in ('4810173324','1234567805','1234567801') or p_ettn is null
 then return query select false,'invalid_test_parameters'::text,null::uuid,null::uuid,null::text;return;end if;
 -- A bounded daily quota prevents repeated sandbox dispatch from accidental double clicks.
 perform pg_advisory_xact_lock(hashtext(p_org::text||'sprint_esmm_sandbox'));
 if (select count(*) from public.isnet_esmm_sandbox_runs where organization_id=p_org and created_at >= now()-interval '24 hours') >= 3
 then return query select false,'daily_limit'::text,null::uuid,null::uuid,null::text;return;end if;
 if exists (select 1 from public.isnet_esmm_sandbox_runs where ettn=p_ettn)
 then return query select false,'document_already_tested'::text,null::uuid,null::uuid,null::text;return;end if;
 insert into public.isnet_esmm_sandbox_runs(organization_id,created_by,test_company_code,ettn)
 values(p_org,p_actor,p_test_company,p_ettn) returning * into row;
 return query select true,'reserved'::text,row.id,row.ettn,row.external_document_code;
exception when unique_violation then
 return query select false,'document_already_tested'::text,null::uuid,null::uuid,null::text;
end $$;
revoke all on function public.reserve_isnet_esmm_sandbox_auto_test(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_isnet_esmm_sandbox_auto_test(uuid,uuid,text,uuid) to service_role;
