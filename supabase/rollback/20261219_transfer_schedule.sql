-- Keep the new optional fields for safe rollback.
CREATE OR REPLACE FUNCTION public.scheduled_used_lessons(p_enrollment_id uuid, p_as_of timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.student_enrollments%rowtype;
  effective_weekdays smallint[];
  local_day date := (p_as_of at time zone 'Europe/Istanbul')::date;
  used_count integer := 0;

begin
  select * into e from public.student_enrollments where id=p_enrollment_id;
  if not found or e.total_lessons <= 0 then return 0; end if;
  if e.start_confirmation_required and e.actual_started_at is null then
    return coalesce(e.used_lessons,0);
  end if;

  select array_agg(v::smallint order by v)
  into effective_weekdays
  from (
    select distinct (case when day=7 then 0 else day end)::smallint as v
    from public.student_attendance_plans ap
    cross join lateral unnest(ap.selected_weekdays) day
    where ap.organization_id=e.organization_id and ap.student_id=e.student_id
      and ap.enrollment_id=e.id and ap.group_id=e.group_id and ap.is_active=true
      and array_length(ap.selected_weekdays,1) is not null
    order by 1
    limit 7
  ) q;

  if array_length(effective_weekdays,1) is null then
    select array_agg(distinct (case when day=7 then 0 else day end)::smallint)
    into effective_weekdays from unnest(e.lesson_weekdays) day;
  end if;
  if array_length(effective_weekdays,1) is null then return 0; end if;

  if e.start_date is null or e.total_lessons is null then return 0; end if;
  -- Read schedules, pauses and exceptions once per enrollment, under caller RLS.
  with slots as materialized (
    select ls.id, (case when ls.weekday=7 then 0 else ls.weekday end) as dow, ls.end_time
    from public.lesson_schedules ls
    where ls.organization_id=e.organization_id and ls.group_id=e.group_id and ls.is_active=true
  ), pauses as materialized (
    select p.closure_date,s.resumed_at
    from public.facility_pause_student_snapshots s
    join public.facility_season_pauses p on p.id=s.pause_id
    where s.enrollment_id=e.id and p.organization_id=e.organization_id
  ), skips as materialized (
    select x.lesson_date from public.lesson_consumption_exceptions x
    where x.organization_id=e.organization_id and x.group_id=e.group_id and x.consume_right=false
      and (x.schedule_id is null or exists(
        select 1 from public.lesson_schedules lsx where lsx.id=x.schedule_id
        and (case when lsx.weekday=7 then 0 else lsx.weekday end)=extract(dow from x.lesson_date)::smallint))
  )
  select count(*) into used_count from (
    select d from generate_series(0, least(local_day,coalesce(e.planned_end_date,local_day))-e.start_date) g(i)
    cross join lateral (select e.start_date + g.i as d) days
    where (e.freeze_start_date is null or d < e.freeze_start_date or (not e.freeze_restart_pending and d >= e.freeze_resume_date))
      and extract(dow from d)::smallint=any(effective_weekdays)
      and exists(select 1 from slots ls where ls.dow=extract(dow from d)::smallint
        and (d<local_day or (d=local_day and ls.end_time<=(p_as_of at time zone 'Europe/Istanbul')::time)
          or exists(select 1 from public.attendance_records ar
            where ar.organization_id=e.organization_id and ar.student_id=e.student_id
              and ar.group_id=e.group_id and ar.lesson_date=d and ar.schedule_id=ls.id
              and ar.status in ('present','absent','excused')
              and (ar.enrollment_id=e.id or ar.enrollment_id is null))))
      and not exists(select 1 from pauses p where d>=p.closure_date and (p.resumed_at is null or d<p.resumed_at))
      and not exists(select 1 from skips x where x.lesson_date=d)
    limit e.total_lessons
  ) eligible;
  return least(used_count,e.total_lessons);
end $function$
;
