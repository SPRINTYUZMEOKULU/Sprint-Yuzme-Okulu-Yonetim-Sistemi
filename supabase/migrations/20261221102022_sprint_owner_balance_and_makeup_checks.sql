set local lock_timeout = '3s';
do $guard$
begin
 if md5(pg_get_functiondef('sprint_monitor.operations(uuid)'::regprocedure)) <> 'a7c026fdf29ddb33f8110b3eab809c89' then
   raise exception 'Review newer operations metrics before deploying';
 end if;
end $guard$;
CREATE OR REPLACE FUNCTION sprint_monitor.operations(o uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with t as (select (now() at time zone 'Europe/Istanbul')::date d), active as (
select e.* from public.student_enrollments e join public.students s on s.id=e.student_id and s.organization_id=o,t where e.organization_id=o and e.status='active' and s.status='active' and not s.is_deleted and e.start_date<=d and (e.freeze_start_date is null or e.freeze_start_date>d or e.freeze_resume_date<=d) and coalesce(greatest(e.planned_end_date,e.compensation_end_date),d)>=d
), balances as (
 select coalesce(sum(b.amount_left),0) total,
        coalesce(sum(b.amount_left) filter(where b.status='active'),0) current_total,
        coalesce(sum(b.amount_left) filter(where b.status='passive'),0) passive_total
 from (
  select s.status,greatest(0,f.amount-f.paid_amount) amount_left
  from public.student_financial_obligations f
  left join public.students s on s.id=f.student_id and s.organization_id=o
  where f.organization_id=o and f.status in ('open','partially_paid')
 ) b
), seats as (select g.branch_id,g.id,g.capacity,count(distinct a.student_id) used from public.training_groups g left join active a on a.group_id=g.id where g.organization_id=o and g.is_active and g.capacity>0 group by g.id,g.branch_id,g.capacity)
select jsonb_build_object(
'Açık alacak TL',balances.total,
'Aktif öğrenci alacağı TL',balances.current_total,
'Pasif öğrenci alacağı TL',balances.passive_total,
'Eski telafi ve yeni paket aynı seansta (7 gün)',(
 select count(distinct c.id)
 from public.student_compensation_lessons c
 join public.student_enrollments n on n.organization_id=o and n.student_id=c.student_id
   and n.status='active' and n.id<>c.enrollment_id and n.group_id=c.target_group_id
 join public.students s on s.organization_id=o and s.id=c.student_id and s.status='active' and not s.is_deleted
 join public.lesson_schedules ls on ls.organization_id=o and ls.group_id=n.group_id and ls.id=c.target_schedule_id and ls.is_active
 where c.organization_id=o and c.status='planned' and c.lesson_date between d and d+6
   and c.lesson_date between n.start_date and n.planned_end_date
   and n.used_lessons<n.total_lessons and ls.weekday%7=extract(dow from c.lesson_date)
   and exists(select 1 from unnest(coalesce(
     (select array_agg(distinct dayno) from public.student_attendance_plans ap
      cross join lateral unnest(ap.selected_weekdays) dayno
      where ap.organization_id=o and ap.student_id=n.student_id and ap.enrollment_id=n.id and ap.group_id=n.group_id and ap.is_active),
     n.lesson_weekdays)) wd where wd%7=ls.weekday%7)
),
'Yoklaması eksik tamamlanmış telafi (30 gün)',(
 select count(*) from public.student_compensation_lessons c
 where c.organization_id=o and c.status='completed' and c.lesson_date between d-29 and d
   and not exists(select 1 from public.attendance_records a where a.organization_id=o
     and a.student_id=c.student_id and a.lesson_date=c.lesson_date and a.group_id=c.target_group_id
     and a.schedule_id=c.target_schedule_id and a.status in ('present','absent','excused','compensation'))
),
'7 gün içinde biten dönem',(select count(*) from active a where greatest(a.planned_end_date,a.compensation_end_date) between d and d+6 and not exists(select from public.student_enrollments n where n.organization_id=o and n.student_id=a.student_id and n.status in ('active','scheduled') and n.start_date>a.start_date)),
'Kapasiteyi aşan grup',(select count(*) from seats where used>capacity),
'30 günde ön kayıt',(select count(*) from public.pre_registrations where organization_id=o and created_at>=now()-interval '30 days'),
'Bu ön kayıtlardan kesinleşen',(select count(*) from public.pre_registrations where organization_id=o and created_at>=now()-interval '30 days' and converted_student_id is not null),
'Dondurma dönemine denk gelen yoklama',(select count(*) from public.attendance_records r join public.student_enrollments e on e.id=r.enrollment_id and e.organization_id=o where r.organization_id=o and r.lesson_date>=d-29 and r.lesson_date>=e.freeze_start_date and (e.freeze_resume_date is null or r.lesson_date<e.freeze_resume_date)),
'Başarısız mesaj (24 saat)',(select count(*) from public.message_logs where organization_id=o and status::text in ('error','failed') and prepared_at>=now()-interval '24 hours'))
||coalesce((select jsonb_object_agg('Boş kontenjan · '||name,n) from (select b.name,sum(greatest(0,c.capacity-c.used)) n from seats c join public.branches b on b.id=c.branch_id and b.organization_id=o group by b.name) slots),'{}'::jsonb) from t cross join balances
$function$;
