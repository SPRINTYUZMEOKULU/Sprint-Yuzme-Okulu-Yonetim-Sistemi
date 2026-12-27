set local lock_timeout='3s';
create or replace function public.sprint_attendance_integrity()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  packages uuid[];
  coaches uuid[];
begin
 if new.organization_id not in ('2aa21b5f-ba88-484e-b450-e50bcc7f2f7d','d64d7c7c-adfd-4b14-81f7-377f887b73c2') then return new; end if;
 if tg_when='AFTER' then
   if tg_op='UPDATE' and (old.organization_id,old.student_id,old.lesson_date,old.schedule_id,old.group_id) is not distinct from (new.organization_id,new.student_id,new.lesson_date,new.schedule_id,new.group_id) then return new; end if;
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.student_id::text,0));
   if exists (
     select 1 from public.attendance_records a
     left join public.lesson_schedules x on x.id=a.schedule_id and x.organization_id=a.organization_id
     left join public.lesson_schedules y on y.id=new.schedule_id and y.organization_id=new.organization_id
     where a.organization_id=new.organization_id and a.student_id=new.student_id and a.lesson_date=new.lesson_date and a.id<>new.id
     and (a.schedule_id=new.schedule_id or x.start_time=y.start_time or (x.start_time<y.end_time and y.start_time<x.end_time)
       or a.status='compensation' or new.status='compensation'
       or exists (select 1 from public.student_compensation_lessons c where c.organization_id=a.organization_id and c.student_id=a.student_id and c.lesson_date=a.lesson_date and c.status in ('planned','completed') and c.target_schedule_id in (a.schedule_id,new.schedule_id)))
   ) then raise exception 'Bu kursiyerin aynı saatte yoklaması var veya aynı gün normal ders ile telafi çakışıyor. Mevcut yoklamayı kontrol edin.'; end if;
   return new;
 end if;
 select array_agg(distinct c.enrollment_id) into packages from public.student_compensation_lessons c
 join public.student_enrollments e on e.id=c.enrollment_id and e.organization_id=c.organization_id and e.student_id=c.student_id
 where c.organization_id=new.organization_id and c.student_id=new.student_id and c.lesson_date=new.lesson_date
 and c.target_group_id=new.group_id and (c.target_schedule_id=new.schedule_id or c.target_schedule_id is null)
 and c.status in ('planned','completed');
 if cardinality(packages)>1 then raise exception 'Birden fazla telafi paketi eşleşti. Öğrenci dosyasını kontrol edin.'; end if;
 if cardinality(packages)=1 then new.enrollment_id:=packages[1]; end if;
 if new.coach_id is null then
   select array_agg(distinct a.coach_id) into coaches from public.lesson_student_assignments a
   where a.organization_id=new.organization_id and a.student_id=new.student_id and a.group_id=new.group_id
    and a.schedule_id=new.schedule_id and a.is_active and a.coach_id is not null;
   if cardinality(coaches)=1 then new.coach_id:=coaches[1]; end if;
 end if;
 return new;
end $$;
revoke all on function public.sprint_attendance_integrity() from public, anon, authenticated;
create trigger zz_sprint_attendance_link before insert or update of student_id,organization_id,group_id,schedule_id,lesson_date,status,enrollment_id on public.attendance_records for each row execute function public.sprint_attendance_integrity();
create trigger aa_sprint_attendance_collision after insert or update of student_id,organization_id,group_id,schedule_id,lesson_date,status on public.attendance_records for each row execute function public.sprint_attendance_integrity();