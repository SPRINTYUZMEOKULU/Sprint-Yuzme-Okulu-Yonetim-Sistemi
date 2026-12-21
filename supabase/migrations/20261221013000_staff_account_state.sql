alter table public.staff add column account_archived_at timestamptz;
alter table public.staff add constraint archived_staff_closed check(account_archived_at is null or (is_active is false and login_enabled is false));
create function public.sprint_staff_state_v1(actor uuid, target uuid, op text)
returns void language plpgsql security invoker set search_path='' as $$
declare a public.profiles%rowtype; p public.profiles%rowtype; s public.staff%rowtype; label text;
begin
 if actor=target or op is null or op not in ('activate','deactivate','archive','restore','enable','disable') then raise exception 'invalid operation'; end if;
 select * into strict a from public.profiles where id=actor and is_active and role in ('owner','admin') for share;
 select * into strict p from public.profiles where id=target and organization_id=a.organization_id and role not in ('owner','guardian') for update;
 select * into strict s from public.staff where auth_user_id=p.id and organization_id=a.organization_id for update;
 if (p.role='admin' or s.is_super_user or op in ('archive','restore')) and a.role<>'owner' then raise exception 'owner required'; end if;
 if (s.account_archived_at is not null) <> (op='restore') then raise exception 'stale state'; end if;
 if op in ('archive','restore') and (p.is_active or s.is_active) then raise exception 'inactive account required'; end if;
 if op in ('enable','disable') and not (p.is_active and s.is_active) then raise exception 'active account required'; end if;
 if op in ('activate','deactivate') then
  update public.profiles set is_active=(op='activate') where id=p.id;
 end if;
 update public.staff set is_active=case when op in ('activate','deactivate') then op='activate' else s.is_active end,
 login_enabled=(op='enable'),account_archived_at=case when op='archive' then now() else null end where id=s.id;
 label:=case op when 'archive' then 'Hesap silinenlere taşındı' when 'restore' then 'Hesap pasif olarak geri alındı' when 'activate' then 'Hesap aktifleştirildi, giriş kapalı' when 'deactivate' then 'Hesap pasife alındı' when 'enable' then 'Giriş açıldı' else 'Giriş kapatıldı' end;
 insert into public.audit_logs(organization_id,actor_profile_id,module_key,action_key,action_label,entity_type,entity_id,description,success,request_path)
 values(a.organization_id,actor,'accounts','account.'||op,label,'profile',p.id::text,label,true,'/kullanicilar-ve-yetkiler');
end $$;
revoke all on function public.sprint_staff_state_v1(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.sprint_staff_state_v1(uuid,uuid,text) to service_role;