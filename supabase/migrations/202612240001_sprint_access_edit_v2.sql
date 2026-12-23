create or replace view public.v_staff_permission_matrix with (security_invoker=true) as
select s.id staff_id,s.organization_id,d.module_key,d.permission_key,d.label,d.description,d.sort_order,coalesce(sp.is_allowed,false) is_allowed
from public.staff s join public.profiles p on p.id=s.auth_user_id and p.organization_id=s.organization_id
cross join public.permission_definitions d left join public.staff_permissions sp on sp.staff_id=s.id and sp.organization_id=s.organization_id and sp.permission_key=d.permission_key
where p.role<>'guardian' and d.is_active;

create function public.sprint_access_edit_v2(a uuid,t uuid,op text,keys_in text[],flag boolean,ids uuid[]) returns integer
language plpgsql security definer set search_path='' as $$
declare
 m public.profiles%rowtype; u public.profiles%rowtype; s public.staff%rowtype;
 prev text[]; nxt text[]; ks text[]; n integer:=0; msg text; mod text:='permissions'; 
begin
 select * into strict m from public.profiles where id=a and is_active and role in ('owner','admin');
 select * into strict u from public.profiles where id=t and organization_id=m.organization_id and role not in ('owner','guardian') and id<>a;
 select * into strict s from public.staff where auth_user_id=t and organization_id=m.organization_id and account_archived_at is null for update;
 if m.role<>'owner' and (u.role='admin' or s.is_super_user or op in ('sessions','super','all','template')) then raise exception 'owner_required'; end if;
 if op='sessions' then
 delete from auth.sessions where user_id=t;
 get diagnostics n=row_count;
 mod:='accounts'; msg:='Oturumlar sonlandırıldı ('||n||')';
 elsif op in ('branches','sync') then
 if op='sync' then flag:=s.all_branches; select array_agg(distinct x) into ids from (select branch_id x from public.staff_branches where staff_id=s.id and organization_id=m.organization_id union select branch_id from public.lesson_staff_assignments where organization_id=m.organization_id and coach_id=t and is_active) q; end if;
 mod:='staff';
 if flag then select array_agg(id order by id) into ids from public.branches where organization_id=m.organization_id and is_active; end if;
 ids:=coalesce(ids,'{}');
 if exists(select 1 from unnest(ids) b where not exists(select 1 from public.branches where id=b and organization_id=m.organization_id and is_active)) then raise exception 'invalid_branch';end if;
 if not flag and exists(select 1 from public.lesson_staff_assignments where organization_id=m.organization_id and coach_id=t and is_active and not(branch_id=any(ids))) then raise exception 'active_lessons';end if;
 select array_agg(b.name order by b.name) into prev from public.staff_branches sb join public.branches b on b.id=sb.branch_id where sb.staff_id=s.id and sb.organization_id=m.organization_id;
 delete from public.staff_branches where staff_id=s.id and organization_id=m.organization_id;
 insert into public.staff_branches(organization_id,staff_id,branch_id) select distinct m.organization_id,s.id,b from unnest(ids) b;
 update public.staff set all_branches=flag,updated_at=now() where id=s.id;
 update public.profiles set branch_id=case when branch_id=any(ids) then branch_id else ids[1] end,updated_at=now() where id=t;
 select array_agg(name order by name) into nxt from public.branches where id=any(ids) and organization_id=m.organization_id;
 msg:='Şubeler güncellendi';
 elsif op in ('one','all','finance','super','template') then
 if op='one' and (cardinality(keys_in)<>1 or keys_in[1]='system.superuser') then raise exception 'invalid_key';end if;
 if op='template' and s.is_super_user then raise exception 'super_active';end if;
 select array_agg(permission_key order by permission_key) into ks from public.permission_definitions where is_active and case op when 'one' then permission_key=keys_in[1] when 'finance' then permission_key like 'finance.%' when 'super' then permission_key='system.superuser' else permission_key<>'system.superuser' end;
 if ks is null or (m.role<>'owner' and exists(select 1 from unnest(ks) k where k ~ '^(permissions|accounts|staff|system)\.')) then raise exception 'invalid_key';end if;
 select array_agg(permission_key order by permission_key) into prev from public.staff_permissions where staff_id=s.id and organization_id=m.organization_id and permission_key=any(ks) and is_allowed;
 insert into public.staff_permissions(organization_id,staff_id,permission_key,is_allowed) select m.organization_id,s.id,k,case when op='template' then k=any(keys_in) else flag end from unnest(ks) k
 on conflict(staff_id,permission_key) do update set is_allowed=excluded.is_allowed,updated_at=now();
 if op='super' then update public.staff set is_super_user=flag,updated_at=now() where id=s.id; end if;
 select array_agg(permission_key order by permission_key) into nxt from public.staff_permissions where staff_id=s.id and organization_id=m.organization_id and permission_key=any(ks) and is_allowed;
 msg:=case op when 'finance' then 'Muhasebe izinleri' when 'template' then 'Rol şablonu' when 'all' then 'Standart izinler' when 'super' then 'Süper kullanıcı' else ks[1] end||' güncellendi';
 else raise exception 'invalid_action';end if;
 insert into public.audit_logs(organization_id,actor_profile_id,actor_staff_id,module_key,action_key,action_label,entity_type,entity_id,description,success,request_path,metadata)
 values(m.organization_id,a,(select id from public.staff where auth_user_id=a and organization_id=m.organization_id),mod,mod||'.'||op,msg,'profile',t,case when op='sessions' then msg else 'Önce: '||coalesce(array_to_string(prev,', '),'Yok')||' → Sonra: '||coalesce(array_to_string(nxt,', '),'Yok') end,true,'/kullanicilar-ve-yetkiler',jsonb_build_object('before',prev,'after',nxt));
 return n;
end $$;
revoke all on function public.sprint_access_edit_v2(uuid,uuid,text,text[],boolean,uuid[]) from public,anon,authenticated;
grant execute on function public.sprint_access_edit_v2(uuid,uuid,text,text[],boolean,uuid[]) to service_role;