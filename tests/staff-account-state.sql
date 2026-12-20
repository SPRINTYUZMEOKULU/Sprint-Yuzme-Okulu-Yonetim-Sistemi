begin;
create temporary table profiles(id uuid,organization_id uuid,role text,is_active boolean);
create temporary table staff(id uuid,organization_id uuid,auth_user_id uuid,is_super_user boolean,is_active boolean,login_enabled boolean);
create temporary table audit_logs(organization_id uuid,actor_profile_id uuid,module_key text,action_key text,action_label text,entity_type text,entity_id text,description text,success boolean,request_path text);
alter table pg_temp.staff add column account_archived_at timestamptz;
alter table pg_temp.staff add constraint archived_staff_closed check(account_archived_at is null or (is_active is false and login_enabled is false));
create function pg_temp.sprint_staff_state_v1(actor uuid, target uuid, op text)
returns void language plpgsql security invoker set search_path='' as $$
declare a pg_temp.profiles%rowtype; p pg_temp.profiles%rowtype; s pg_temp.staff%rowtype; label text;
begin
 if actor=target or op is null or op not in ('activate','deactivate','archive','restore','enable','disable') then raise exception 'invalid operation'; end if;
 select * into strict a from pg_temp.profiles where id=actor and is_active and role in ('owner','admin') for share;
 select * into strict p from pg_temp.profiles where id=target and organization_id=a.organization_id and role not in ('owner','guardian') for update;
 select * into strict s from pg_temp.staff where auth_user_id=p.id and organization_id=a.organization_id for update;
 if (p.role='admin' or s.is_super_user or op in ('archive','restore')) and a.role<>'owner' then raise exception 'owner required'; end if;
 if (s.account_archived_at is not null) <> (op='restore') then raise exception 'stale state'; end if;
 if op in ('archive','restore') and (p.is_active or s.is_active) then raise exception 'inactive account required'; end if;
 if op in ('enable','disable') and not (p.is_active and s.is_active) then raise exception 'active account required'; end if;
 if op in ('activate','deactivate') then
  update pg_temp.profiles set is_active=(op='activate') where id=p.id;
 end if;
 update pg_temp.staff set is_active=case when op in ('activate','deactivate') then op='activate' else s.is_active end,
 login_enabled=(op='enable'),account_archived_at=case when op='archive' then now() else null end where id=s.id;
 label:=case op when 'archive' then 'Hesap silinenlere taşındı' when 'restore' then 'Hesap pasif olarak geri alındı' when 'activate' then 'Hesap aktifleştirildi, giriş kapalı' when 'deactivate' then 'Hesap pasife alındı' when 'enable' then 'Giriş açıldı' else 'Giriş kapatıldı' end;
 insert into pg_temp.audit_logs(organization_id,actor_profile_id,module_key,action_key,action_label,entity_type,entity_id,description,success,request_path)
 values(a.organization_id,actor,'accounts','account.'||op,label,'profile',p.id::text,label,true,'/kullanicilar-ve-yetkiler');
end $$;

do $test$ declare a uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); begin
insert into pg_temp.profiles values(a,o,'owner',true),(p,o,'coach',true);
insert into pg_temp.staff values(gen_random_uuid(),o,p,false,true,true);
perform pg_temp.sprint_staff_state_v1(a,p,'deactivate');
perform pg_temp.sprint_staff_state_v1(a,p,'archive');
if not exists(select from pg_temp.staff where account_archived_at is not null and not login_enabled and not is_active) then raise exception 'archive'; end if;
begin perform pg_temp.sprint_staff_state_v1(a,p,'activate');raise exception 'not blocked' using errcode='XX000';exception when raise_exception then null; end;
perform pg_temp.sprint_staff_state_v1(a,p,'restore');
perform pg_temp.sprint_staff_state_v1(a,p,'activate');
if exists(select from pg_temp.staff where login_enabled) then raise exception 'login'; end if;
perform pg_temp.sprint_staff_state_v1(a,p,'enable');
end $test$;
select count(*) from pg_temp.audit_logs;rollback;