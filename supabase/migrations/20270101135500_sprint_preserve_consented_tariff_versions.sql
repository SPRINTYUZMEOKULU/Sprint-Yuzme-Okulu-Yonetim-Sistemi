alter table public.course_packages add column if not exists tariff_family uuid not null default gen_random_uuid();
update public.course_packages a set tariff_family=b.tariff_family
from public.course_packages b where a.organization_id=b.organization_id and a.name=b.name||' (2026)' and not a.is_active and b.is_active and a.lesson_count=b.lesson_count and a.tariff_family<>b.tariff_family;
create unique index if not exists course_one_live_tariff on public.course_packages(organization_id,tariff_family) where is_active;
create or replace function public.sprint_version_tariff() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.tariff_family<>old.tariff_family or new.organization_id<>old.organization_id then raise exception 'Tarife kimliği değiştirilemez'; end if;
 if not old.is_active and (new.price,new.lesson_count,new.course_type,new.name) is distinct from (old.price,old.lesson_count,old.course_type,old.name) then raise exception 'Pasif paket düzenlenemez'; end if;
 if (new.price,new.lesson_count,new.course_type,new.name) is not distinct from (old.price,old.lesson_count,old.course_type,old.name) then return new; end if;
 if not new.is_active then
   if pg_trigger_depth()=2 and new.name like '% (arşiv '||left(old.id::text,8)||')' then return new; end if;
   raise exception 'Paket değişikliği ve kapatma ayrı yapılmalı';
 end if;
 update public.course_packages set name=old.name||' (arşiv '||left(old.id::text,8)||')',price=old.price,lesson_count=old.lesson_count,course_type=old.course_type,is_active=false where id=old.id;
 if not found then raise exception 'Tarife arşivlenemedi'; end if;
 insert into public.course_packages(organization_id,name,price,lesson_count,course_type,is_active,tariff_family) values(old.organization_id,new.name,new.price,new.lesson_count,new.course_type,true,old.tariff_family);
 return new;
end $$;
drop trigger if exists sprint_version_tariff on public.course_packages;
create trigger sprint_version_tariff after update on public.course_packages for each row execute function public.sprint_version_tariff();
create or replace function public.sprint_check_accepted_tariff() returns trigger language plpgsql security invoker set search_path='' as $$
declare agreed jsonb;
begin
 if not exists(select 1 from public.students where id=new.student_id and organization_id=new.organization_id and status='pre_registration') then return new; end if;
 select form_snapshot->'course' into agreed from public.registration_consents where student_id=new.student_id and organization_id=new.organization_id and rules_accepted and form_snapshot#>>'{course,package_id}' is not null order by accepted_at desc,created_at desc limit 1;
 if agreed is not null and not exists(select 1 from public.course_packages where id=new.package_id and organization_id=new.organization_id and id::text=agreed->>'package_id' and price=(agreed->>'package_price')::numeric) then raise exception 'Paket veya ücret değişti. Yeniden onay gerekiyor.'; end if;
 return new;
end $$;
drop trigger if exists zz_check_accepted_tariff on public.student_enrollments;
create trigger zz_check_accepted_tariff before insert on public.student_enrollments for each row execute function public.sprint_check_accepted_tariff();