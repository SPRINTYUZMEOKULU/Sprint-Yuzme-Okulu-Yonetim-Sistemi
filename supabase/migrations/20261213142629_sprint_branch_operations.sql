create or replace function sprint_monitor.operations(o uuid) returns jsonb language sql stable set search_path='' as $$
with t as (select (now() at time zone 'Europe/Istanbul')::date d), active as (
select e.* from public.student_enrollments e join public.students s on s.id=e.student_id and s.organization_id=o,t where e.organization_id=o and e.status='active' and s.status='active' and not s.is_deleted and e.start_date<=d and (e.freeze_start_date is null or e.freeze_start_date>d or e.freeze_resume_date<=d) and coalesce(greatest(e.planned_end_date,e.compensation_end_date),d)>=d
), seats as (select g.branch_id,g.id,g.capacity,count(distinct a.student_id) used from public.training_groups g left join active a on a.group_id=g.id where g.organization_id=o and g.is_active and g.capacity>0 group by g.id,g.branch_id,g.capacity)
select jsonb_build_object(
'Açık alacak TL',(select coalesce(sum(greatest(0,amount-paid_amount)),0) from public.student_financial_obligations where organization_id=o and status in ('open','partially_paid')),
'7 gün içinde biten dönem',(select count(*) from active a where greatest(a.planned_end_date,a.compensation_end_date) between d and d+6 and not exists(select from public.student_enrollments n where n.organization_id=o and n.student_id=a.student_id and n.status in ('active','scheduled') and n.start_date>a.start_date)),
'Kapasiteyi aşan grup',(select count(*) from seats where used>capacity),
'30 günde ön kayıt',(select count(*) from public.pre_registrations where organization_id=o and created_at>=now()-interval '30 days'),
'Bu ön kayıtlardan kesinleşen',(select count(*) from public.pre_registrations where organization_id=o and created_at>=now()-interval '30 days' and converted_student_id is not null),
'Dondurma dönemine denk gelen yoklama',(select count(*) from public.attendance_records r join public.student_enrollments e on e.id=r.enrollment_id and e.organization_id=o where r.organization_id=o and r.lesson_date>=d-29 and r.lesson_date>=e.freeze_start_date and (e.freeze_resume_date is null or r.lesson_date<e.freeze_resume_date)),
'Başarısız mesaj (24 saat)',(select count(*) from public.message_logs where organization_id=o and status::text in ('error','failed') and prepared_at>=now()-interval '24 hours'))
||coalesce((select jsonb_object_agg('Boş kontenjan · '||name,n) from (select b.name,sum(greatest(0,c.capacity-c.used)) n from seats c join public.branches b on b.id=c.branch_id and b.organization_id=o group by b.name) slots),'{}'::jsonb) from t
$$;
alter function sprint_monitor.measure(uuid) rename to base_measure;
create function sprint_monitor.measure(o uuid) returns jsonb language sql stable set search_path='' as $$select sprint_monitor.base_measure(o)||sprint_monitor.operations(o)$$;
select sprint_monitor.capture();