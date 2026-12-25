-- Staff changes are staged only when the existing rule requests approval.
-- The queue is service-only. Never apply data provided by an approval card.
create table public.sprint_staff_review_v1(
 request_id uuid primary key references public.approval_requests(id) on delete cascade,
 organization_id uuid not null, actor uuid not null, target uuid not null,
 operation text not null, payload jsonb not null, snapshot jsonb not null, summary text not null
);
alter table public.sprint_staff_review_v1 enable row level security;
revoke all on public.sprint_staff_review_v1 from public, anon, authenticated;
grant select,insert,delete on public.sprint_staff_review_v1 to service_role;
create or replace function public.sprint_staff_review_action_v1(
 actor_id uuid, target_id uuid, operation text, payload jsonb, request_id_in uuid, decision text, note text)
returns text language plpgsql security definer set search_path='' as $body$
declare
 a public.profiles%rowtype; u public.profiles%rowtype; s public.staff%rowtype;
 reviewer public.profiles%rowtype; req public.approval_requests%rowtype;
 task public.sprint_staff_review_v1%rowtype;
 org uuid; rid uuid; rule text; required_key text; summary_text text;
 op text:=operation; args jsonb:=payload; target uuid:=target_id; who uuid:=actor_id;
 state_now jsonb; new_role text; key_name text; enabled boolean; branch_ids_input uuid[];
begin
 if request_id_in is not null then
   if decision is null or decision not in ('approve','reject') then raise exception 'decision_required'; end if;
   select * into strict reviewer from public.profiles where id=actor_id and role='owner' and is_active for share;
   select * into strict req from public.approval_requests where id=request_id_in and organization_id=reviewer.organization_id and status='pending' and module='staff' for update;
   select * into strict task from public.sprint_staff_review_v1 taskrow where taskrow.request_id=req.id and taskrow.organization_id=req.organization_id and taskrow.actor=req.requested_by and taskrow.target::text=req.entity_id and taskrow.actor<>actor_id for update;
   if decision='reject' then
     update public.approval_requests set status='rejected',reviewed_at=now(),reviewed_by=actor_id,reviewed_by_name=reviewer.full_name,review_note=note where id=req.id;
     delete from public.sprint_staff_review_v1 where request_id=req.id;
     return 'rejected';
   end if;
   if req.description is distinct from task.summary or req.request_label is distinct from task.summary or req.reason is distinct from task.summary or req.created_at < now()-interval '7 days' then raise exception 'stale_request'; end if;
   who:=task.actor; target:=task.target; op:=task.operation; args:=task.payload;
 end if;
 select * into strict a from public.profiles where id=who and is_active and role in ('admin','owner') for share;
 org:=a.organization_id;
 if a.role='owner' then
   if request_id_in is not null then raise exception 'stale_request'; end if;
   return 'direct';
 end if;
 select * into strict u from public.profiles where id=target and organization_id=org and role not in ('owner','admin','guardian') and id<>who for update;
 select * into strict s from public.staff where auth_user_id=u.id and organization_id=org and not is_super_user and account_archived_at is null for update;
 required_key:=case when op='role' then 'staff.edit' when op='deactivate' then 'staff.disable' when op in ('branches','sync') then 'staff.branches' when op in ('one','finance') then 'permissions.edit' end;
 if required_key is null or not exists(select 1 from public.staff x left join public.staff_permissions sp on sp.staff_id=x.id and sp.organization_id=org and sp.permission_key=required_key and sp.is_allowed where x.auth_user_id=who and x.organization_id=org and x.is_active and x.login_enabled and x.account_archived_at is null and (x.is_super_user or sp.id is not null)) then raise exception 'not_allowed'; end if;
 rule:=case when op='deactivate' then 'staff_delete' else 'staff_role_change' end;
 if request_id_in is null and not exists(select 1 from public.approval_rules where organization_id=org and rule_key=rule and is_active and requires_approval) then return 'direct'; end if;
 new_role:=args->>'role'; key_name:=args->>'key'; enabled:=(args->>'flag')::boolean;
 if op='role' and (new_role is null or new_role not in ('accounting','coach','registration_staff','branch_manager')) then raise exception 'invalid_role'; end if;
 if op='one' and (key_name ~ '^(permissions|accounts|staff|system)\.' or not exists(select 1 from public.permission_definitions where permission_key=key_name and is_active)) then raise exception 'invalid_key'; end if;
 select array_agg(x::uuid) into branch_ids_input from jsonb_array_elements_text(args->'ids') x;
 state_now:=jsonb_build_object('active',u.is_active,'role',u.role,'name',u.full_name,'login',s.login_enabled,'all',s.all_branches,
 'branches',(select jsonb_agg(b.branch_id order by b.branch_id) from public.staff_branches b where b.staff_id=s.id and b.organization_id=org),
 'lessons',(select jsonb_agg(distinct b.branch_id order by b.branch_id) from public.lesson_staff_assignments b where b.organization_id=org and b.coach_id=u.id and b.is_active),
 'permissions',(select jsonb_agg(p.permission_key order by p.permission_key) from public.staff_permissions p where p.staff_id=s.id and p.organization_id=org and p.is_allowed));
 if request_id_in is null then
   if exists(select 1 from public.sprint_staff_review_v1 x join public.approval_requests r on x.request_id=r.id where x.target=u.id and x.organization_id=org and r.status='pending') then raise exception 'already_pending'; end if;
   summary_text:=u.full_name||' · '||case op when 'role' then 'Yeni rol '||new_role when 'deactivate' then 'Hesabı pasife al ve girişi kapat'
   when 'branches' then case when enabled then 'Tüm şubelere erişim' else 'Şubeler '||coalesce((select string_agg(name,', ') from public.branches where id=any(branch_ids_input) and organization_id=org),'Yok') end
   when 'sync' then 'Aktif derslerin şubelerini ekle'
   else (case when op='finance' then 'Tüm finans izinleri' else (select label from public.permission_definitions where permission_key=key_name) end)||case when enabled then ' açılsın' else ' kapatılsın' end end;
   insert into public.approval_requests(organization_id,request_type,module,entity_type,entity_id,requested_by,requested_by_name,reason,description,request_label,metadata)
   values(org,rule,'staff','profile',u.id::text,who,a.full_name,summary_text,summary_text,summary_text,jsonb_build_object('source','staff_review_v1')) returning id into rid;
   insert into public.sprint_staff_review_v1 values(rid,org,who,u.id,op,args,state_now,summary_text);
   return 'pending';
 end if;
 if state_now is distinct from task.snapshot or req.request_type<>rule then raise exception 'stale_request'; end if;
 if op='deactivate' then perform public.sprint_staff_state_v1(who,u.id,op);
 elsif op='role' then
   update public.profiles set role=new_role::public.user_role where id=u.id;
   update public.staff set staff_type=new_role,title=case new_role when 'coach' then 'Eğitmen' when 'registration_staff' then 'Kayıt Personeli' when 'accounting' then 'Muhasebe' else 'Şube Yöneticisi' end where id=s.id;
   update auth.users set raw_user_meta_data=coalesce(raw_user_meta_data,'{}'::jsonb)||jsonb_build_object('role',new_role) where id=u.id;
   if not found then raise exception 'missing_auth'; end if;
 else perform public.sprint_access_edit_v2(who,u.id,op,array[key_name],enabled,coalesce(branch_ids_input,'{}'::uuid[])); end if;
 update public.approval_requests set status='approved',reviewed_at=now(),applied_at=now(),reviewed_by=actor_id,reviewed_by_name=reviewer.full_name,review_note=note where id=req.id;
 insert into public.audit_logs(organization_id,actor_profile_id,module_key,action_key,action_label,entity_type,entity_id,description,success,request_path,metadata)
 values(org,actor_id,'staff','staff.review.approve','Personel işlemi onaylandı','profile',u.id,task.summary,true,'/onay-merkezi',jsonb_build_object('request',req.id,'requested_by',who,'old_role',u.role));
 delete from public.sprint_staff_review_v1 where request_id=req.id;
 return 'approved';
end $body$;
revoke all on function public.sprint_staff_review_action_v1(uuid,uuid,text,jsonb,uuid,text,text) from public, anon, authenticated;
grant execute on function public.sprint_staff_review_action_v1(uuid,uuid,text,jsonb,uuid,text,text) to service_role;