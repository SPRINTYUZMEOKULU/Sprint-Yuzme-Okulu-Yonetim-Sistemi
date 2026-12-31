CREATE OR REPLACE FUNCTION public.sync_attendance_lesson_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  attendance public.attendance_records%rowtype;
begin
  -- An attendance mark on a booked makeup consumes only the makeup.
  -- Keep ordinary recalculation for a transfer between different sessions.
  if tg_op = 'DELETE' then attendance := old; else attendance := new; end if;
  if (tg_op <> 'UPDATE' or
      (old.organization_id,old.student_id,old.group_id,old.schedule_id,old.lesson_date,old.enrollment_id)
      is not distinct from
      (new.organization_id,new.student_id,new.group_id,new.schedule_id,new.lesson_date,new.enrollment_id))
    and exists (
      select 1 from public.student_compensation_lessons c
      where c.organization_id=attendance.organization_id and c.student_id=attendance.student_id
        and c.lesson_date=attendance.lesson_date and c.target_group_id=attendance.group_id
        and c.target_schedule_id=attendance.schedule_id and c.status in ('planned','completed')
    ) then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  -- Editing attendance metadata must not rebuild scheduled balances from attendance alone.
  if tg_op='UPDATE' and new.organization_id='2aa21b5f-ba88-484e-b450-e50bcc7f2f7d'
    and (old.organization_id,old.student_id,old.enrollment_id,old.group_id,old.schedule_id,old.lesson_date,old.status)
    is not distinct from (new.organization_id,new.student_id,new.enrollment_id,new.group_id,new.schedule_id,new.lesson_date,new.status)
  then return new; end if;
  -- A historical makeup link correction is not a new attendance event.
  if tg_op='UPDATE' and new.organization_id='2aa21b5f-ba88-484e-b450-e50bcc7f2f7d'
    and new.lesson_date<date '2026-12-27'
    and new.enrollment_id is distinct from old.enrollment_id
    and (to_jsonb(new)-'enrollment_id')=(to_jsonb(old)-'enrollment_id')
    and exists(select 1 from public.student_compensation_lessons c
      join public.student_enrollments e on e.id=c.enrollment_id and e.student_id=c.student_id and e.organization_id=c.organization_id
      where c.organization_id=new.organization_id and c.student_id=new.student_id
      and c.lesson_date=new.lesson_date and c.target_group_id=new.group_id and c.target_schedule_id=new.schedule_id
      and c.status='completed' and c.enrollment_id=new.enrollment_id and e.start_date<=new.lesson_date)
  then return new; end if;
  if tg_op = 'DELETE' then
    perform public.recalculate_enrollment_used_lessons(old.enrollment_id);
    return old;
  end if;

  perform public.recalculate_enrollment_used_lessons(new.enrollment_id);

  if tg_op = 'UPDATE' and old.enrollment_id is distinct from new.enrollment_id then
    perform public.recalculate_enrollment_used_lessons(old.enrollment_id);
  end if;

  return new;
end;
$function$
;