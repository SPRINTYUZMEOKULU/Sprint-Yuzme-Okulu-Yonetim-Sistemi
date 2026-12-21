-- No enrollment or attendance writes during installation.
set local lock_timeout = '3s';
do $guard$
begin
 if md5(pg_get_functiondef('public.sync_scheduled_used_lessons(uuid)'::regprocedure)) <> '0459b931bdf100186a2557e2493a2f3b' then
   raise exception 'Unexpected sync definition. Review the newer revision first.';
 end if;
end $guard$;
CREATE OR REPLACE FUNCTION public.sync_scheduled_used_lessons(p_organization_id uuid DEFAULT private.current_user_organization_id())
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare changed integer := 0;
begin
 with calculated as materialized (
   select e.id, public.scheduled_used_lessons(e.id) as new_used_lessons
   from public.student_enrollments e
   where e.organization_id=p_organization_id and e.status='active'
     -- Keep historical balances for inactive students. Recalculate after reactivation.
     and not exists (
       select 1 from public.students st
       where st.id=e.student_id and st.organization_id=e.organization_id
         and st.status='passive'
         and e.planned_end_date is not null
         and greatest(e.planned_end_date,e.compensation_end_date)<(now() at time zone 'Europe/Istanbul')::date
         and e.freeze_start_date is null
     )
 )
 update public.student_enrollments e
 set used_lessons=c.new_used_lessons, updated_at=now()
 from calculated c where e.id=c.id and e.used_lessons is distinct from c.new_used_lessons;
 get diagnostics changed=row_count;

 -- Attendance alone completes makeups. Never consume a right on a timer.
 -- Reconcile only if the plan was linked after attendance was saved.
 update public.student_compensation_lessons c
 set status='completed',completed_at=coalesce(a.updated_at,now()),
     completed_by=coalesce(a.updated_by,a.recorded_by),updated_at=now()
 from public.attendance_records a
 where c.organization_id=p_organization_id and c.status='planned'
   and c.lesson_date>=date '2026-12-20'
   and c.lesson_date<=(now() at time zone 'Europe/Istanbul')::date
   and a.organization_id=c.organization_id and a.student_id=c.student_id
   and a.lesson_date=c.lesson_date and a.group_id=c.target_group_id
   and a.schedule_id=c.target_schedule_id
   and a.status in ('compensation','present','absent','excused');
 return changed;
end
$function$;
