do $guard$ begin
 if md5(pg_get_functiondef('public.scheduled_used_lessons(uuid,timestamptz)'::regprocedure))<>'6e327a6590f85f45ed9166a9708f9e7d' then raise exception 'Recheck schedule function version'; end if;
end $guard$;
alter table public.student_enrollments
 add column transfer_effective_date date,
 add column transfer_group_id uuid,
 add column transfer_used_lessons integer check (transfer_used_lessons>=0);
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
  carried integer := 0;
  count_from date;

begin
  select * into e from public.student_enrollments where id=p_enrollment_id;
  if not found or e.total_lessons <= 0 then return 0; end if;
  if e.start_confirmation_required and e.actual_started_at is null then
    return coalesce(e.used_lessons,0);
  end if;

  count_from := e.start_date;
  if e.transfer_group_id=e.group_id and e.transfer_effective_date is not null
     and e.transfer_used_lessons is not null then
    carried := least(e.total_lessons,greatest(0,e.transfer_used_lessons));
    count_from := greatest(e.start_date,e.transfer_effective_date);
    if carried=e.total_lessons or local_day<count_from then return carried; end if;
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
  if array_length(effective_weekdays,1) is null then return carried; end if;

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
    select d from generate_series(0, least(local_day,coalesce(e.planned_end_date,local_day))-count_from) g(i)
    cross join lateral (select count_from + g.i as d) days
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
    limit (e.total_lessons-carried)
  ) eligible;
  return least(carried+used_count,e.total_lessons);
end $function$
;
create temp table student_enrollments(id uuid,organization_id uuid,student_id uuid,group_id uuid,total_lessons integer,used_lessons integer,start_date date,planned_end_date date,lesson_weekdays smallint[],start_confirmation_required boolean default false,actual_started_at timestamptz,freeze_start_date date,freeze_resume_date date,freeze_restart_pending boolean,transfer_effective_date date,transfer_group_id uuid,transfer_used_lessons int) on commit drop;
create temp table student_attendance_plans (like public.student_attendance_plans) on commit drop;
create temp table lesson_schedules(id uuid,organization_id uuid,group_id uuid,weekday int,end_time time,is_active boolean) on commit drop;
create temp table facility_pause_student_snapshots (like public.facility_pause_student_snapshots) on commit drop;
create temp table facility_season_pauses (like public.facility_season_pauses) on commit drop;
create temp table lesson_consumption_exceptions (like public.lesson_consumption_exceptions) on commit drop;
create temp table attendance_records (like public.attendance_records) on commit drop;
do $test$
declare k uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); t timestamptz:='2026-12-21 19:00:00+03';
begin
 execute replace(pg_get_functiondef('public.scheduled_used_lessons(uuid,timestamptz)'::regprocedure),'public.','pg_temp.');
 insert into pg_temp.lesson_schedules values(gen_random_uuid(),o,g,1,'20:00',true),(gen_random_uuid(),o,g,1,'21:00',true);
 insert into pg_temp.student_enrollments(id,organization_id,student_id,group_id,total_lessons,used_lessons,start_date,planned_end_date,lesson_weekdays,transfer_effective_date,transfer_group_id,transfer_used_lessons)
 values(k,o,gen_random_uuid(),g,8,3,'2026-11-02','2027-02-22','{1}','2026-12-21',g,3);
 if pg_temp.scheduled_used_lessons(k,t)<>3 or pg_temp.scheduled_used_lessons(k,t-interval '1 day')<>3 then raise exception 'premature consumption'; end if;
 if pg_temp.scheduled_used_lessons(k,t+interval '3 hours')<>4 then raise exception 'same day counted twice'; end if;
 if pg_temp.scheduled_used_lessons(k,t+interval '50 days')<>8 then raise exception 'package cap'; end if;
 update pg_temp.student_enrollments set transfer_effective_date='2026-12-28',transfer_used_lessons=4;
 if pg_temp.scheduled_used_lessons(k,t+interval '8 days')<>5 then raise exception 'second transfer'; end if;
 update pg_temp.student_enrollments set transfer_group_id=null,transfer_effective_date=null,transfer_used_lessons=null;
 if pg_temp.scheduled_used_lessons(k,t)<>7 then raise exception 'legacy schedule'; end if;
end $test$;
drop function pg_temp.scheduled_used_lessons(uuid,timestamptz);