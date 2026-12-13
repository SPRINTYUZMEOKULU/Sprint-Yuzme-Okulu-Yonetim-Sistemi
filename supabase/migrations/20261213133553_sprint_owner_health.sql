create schema if not exists sprint_monitor;
revoke all on schema sprint_monitor from public,anon,authenticated;
create table sprint_monitor.daily(org uuid primary key, checked timestamptz not null, metrics jsonb not null);
create function sprint_monitor.measure(o uuid) returns jsonb language sql stable set search_path='' as $$
with t as (select (now() at time zone 'Europe/Istanbul')::date d)
select jsonb_build_object(
'Bitişi geçmiş aktif dönemler',(select count(*) from public.student_enrollments e join public.students s on s.id=e.student_id and s.organization_id=o where e.organization_id=o and s.status='active' and not s.is_deleted and e.status='active' and e.planned_end_date<d and greatest(e.planned_end_date,e.compensation_end_date)<d and not exists(select from public.student_enrollments n where n.student_id=e.student_id and n.start_date>e.start_date and n.organization_id=o) and not exists(select from public.student_compensation_lessons c where c.enrollment_id=e.id and c.status='planned')),
'Geçmiş tarihli açık telafi',(select count(*) from public.student_compensation_lessons where organization_id=o and status='planned' and lesson_date<d),
'Uygulanma tarihi eksik onay',(select count(*) from public.approval_requests where organization_id=o and status='approved' and applied_at is null),
'Tekrarlanan yoklama grupları',(select count(*) from (select 1 from public.attendance_records where organization_id=o group by student_id,lesson_date,schedule_id having count(*)>1) a),
'Kontrol edilecek benzer tahsilatlar',(select count(*) from (select 1 from public.student_payments where organization_id=o and payment_status='received' and received_at>=now()-interval '30 days' group by student_id,enrollment_id,amount,payment_method,date_trunc('minute',received_at) having count(*)>1) b),
'Bilgi bekleyen ödeme formu',(select count(*) from public.payment_document_requests where organization_id=o and status='waiting_customer' and created_at>=now()-interval '30 days'),
'Yönetici onayı bekleyen',(select count(*) from public.approval_requests where organization_id=o and status='pending'),
'Bugün tahsil edilen TL',(select coalesce(sum(amount),0) from public.student_payments where organization_id=o and payment_status='received' and currency='TRY' and (received_at at time zone 'Europe/Istanbul')::date=d),
'Bu ay tahsil edilen TL',(select coalesce(sum(amount),0) from public.student_payments where organization_id=o and payment_status='received' and currency='TRY' and (received_at at time zone 'Europe/Istanbul')::date between date_trunc('month',d)::date and d)
) from t
$$;
create function sprint_monitor.capture() returns void language sql set search_path='' as $$
insert into sprint_monitor.daily select id,now(),sprint_monitor.measure(id) from public.organizations
on conflict(org) do update set checked=excluded.checked,metrics=excluded.metrics
$$;
create function public.sprint_owner_health_v1() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('live',sprint_monitor.measure(p.organization_id),'checked',a.checked,'previous',a.metrics,'jobs',(select jsonb_object_agg(j.jobname,coalesce(r.status,'pending')) from cron.job j left join lateral(select status from cron.job_run_details where jobid=j.jobid order by start_time desc limit 1)r on true where j.jobname in ('sprint-activate-renewals-daily','sprint-background-notifications','sprint-nightly-health')))
from public.profiles p left join sprint_monitor.daily a on a.org=p.organization_id where p.id=auth.uid() and p.is_active and p.role='owner' and p.organization_id is not null
$$;
revoke all on function public.sprint_owner_health_v1() from public,anon;
grant execute on function public.sprint_owner_health_v1() to authenticated;
select sprint_monitor.capture();
select cron.schedule('sprint-nightly-health','15 21 * * *','select sprint_monitor.capture()');