create or replace function private.sprint_due_tariffs() returns integer language plpgsql security invoker set search_path='' as $$
declare x record; n integer:=0; today date:=(now() at time zone 'Europe/Istanbul')::date;
begin
for x in select e.id,e.organization_id,e.student_id,c.price oldprice,t.price newprice,t.id newpkg
from public.student_enrollments e join public.students s on s.id=e.student_id and s.organization_id=e.organization_id
join public.course_packages c on c.id=e.package_id and c.organization_id=e.organization_id
join public.course_packages t on t.tariff_family=c.tariff_family and t.organization_id=e.organization_id and t.is_active and t.lesson_count=c.lesson_count
where e.status='active' and s.status='active' and not s.is_deleted and not c.is_active and e.start_date between date '2027-01-01' and today
and e.start_date >= (t.created_at at time zone 'Europe/Istanbul')::date and e.total_lessons=c.lesson_count
and exists(select from public.student_renewal_events r where r.new_enrollment_id=e.id and r.student_id=e.student_id and r.organization_id=e.organization_id and r.renewal_status in ('scheduled','completed'))
order by e.id for update of e,s loop
perform 1 from public.student_financial_obligations where enrollment_id=x.id for update;
if exists(select from public.student_payments where enrollment_id=x.id and cancelled_at is null and amount>0)
or exists(select from public.student_payment_plans where enrollment_id=x.id and status<>'cancelled')
or exists(select from public.student_financial_obligations where enrollment_id=x.id and (paid_amount>0 or paid_at is not null or (title like 'Paket ücreti%' and (amount<>x.oldprice or status<>'open'))))
or (select count(*) from public.student_financial_obligations where enrollment_id=x.id and title like 'Paket ücreti%')>1 then continue; end if;
update public.student_enrollments set package_id=x.newpkg,updated_at=now() where id=x.id;
update public.student_financial_obligations set amount=x.newprice,updated_at=now() where enrollment_id=x.id and student_id=x.student_id and organization_id=x.organization_id and title like 'Paket ücreti%' and status='open' and amount=x.oldprice and coalesce(paid_amount,0)=0;
n:=n+1;
end loop;
return n;
end $$;
revoke all on function private.sprint_due_tariffs() from public,anon,authenticated;
select cron.schedule('sprint-unpaid-renewal-tariffs','1 * * * *','select private.sprint_due_tariffs();');