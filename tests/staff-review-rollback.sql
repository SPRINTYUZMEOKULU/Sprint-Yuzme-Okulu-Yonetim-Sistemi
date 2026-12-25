do $check$
declare
 org uuid; adm uuid:=gen_random_uuid(); tgt uuid:=gen_random_uuid(); own uuid; sid uuid; rid uuid; res text; data jsonb; k text; rejected boolean;
begin
 select id,organization_id into strict own,org from public.profiles where role='owner' and is_active limit 1;
 begin
 insert into auth.users(id,email,raw_user_meta_data,created_at,updated_at) values(adm,adm::text||'@example.invalid','{}',now(),now()),(tgt,tgt::text||'@example.invalid','{}',now(),now());
 insert into public.profiles(id,organization_id,role,is_active,full_name) values(adm,org,'admin',true,'Sprint Test A'),(tgt,org,'coach',true,'Sprint Test B') on conflict(id) do update set organization_id=excluded.organization_id,role=excluded.role,is_active=true,full_name=excluded.full_name;
 insert into public.staff(organization_id,auth_user_id,first_name,last_name,is_active,login_enabled,is_super_user) values(org,adm,'Sprint','Test A',true,true,false),(org,tgt,'Sprint','Test B',true,true,false);
 select id into strict sid from public.staff where auth_user_id=adm;
 insert into public.staff_permissions(organization_id,staff_id,permission_key,is_allowed) select org,sid,x,true from unnest(array['permissions.edit','staff.edit','staff.disable','staff.branches']) x;
 update public.approval_rules set requires_approval=true,is_active=true where organization_id=org and rule_key in ('staff_role_change','staff_delete');
 foreach k in array array['one','finance','branches','role','deactivate'] loop
 data:=jsonb_build_object('flag',true,'key','students.view','role','registration_staff','ids','[]'::jsonb);
 select public.sprint_staff_review_action_v1(adm,tgt,k,data,null,null,null) into res;
 if res<>'pending' then raise exception 'expected pending';end if;
 select request_id into strict rid from public.sprint_staff_review_v1 where target=tgt;
 if k='one' then
 if exists(select 1 from public.staff_permissions sp join public.staff s on s.id=sp.staff_id where s.auth_user_id=tgt and sp.is_allowed) then raise exception 'premature change';end if;
 rejected:=false;
 begin perform public.sprint_staff_review_action_v1(adm,null,null,null,rid,'approve',null);exception when no_data_found then rejected:=true;end;
 if not rejected then raise exception 'self approval';end if;
 end if;
 select public.sprint_staff_review_action_v1(own,null,null,null,rid,case when k='finance' then 'reject' else 'approve' end,null) into res;
 if res is distinct from (case when k='finance' then 'rejected' else 'approved' end) then raise exception 'review failed';end if;
 end loop;
 if not exists(select 1 from public.profiles where id=tgt and not is_active and role='registration_staff') then raise exception 'state mismatch';end if;
 if not exists(select 1 from public.staff_permissions sp join public.staff s on s.id=sp.staff_id where s.auth_user_id=tgt and sp.permission_key='students.view' and sp.is_allowed) then raise exception 'permission missing'; end if;
 raise exception sqlstate 'ZX999' using message='undo test';
 exception when sqlstate 'ZX999' then null;
 end;
 if exists(select 1 from auth.users where id in (tgt,adm)) then raise exception 'cleanup failed';end if;
end $check$;