-- Keep the makeup date in sync when a remaining right belongs to a closed package.
-- Leave regular end dates, status and used lessons unchanged.
CREATE OR REPLACE FUNCTION public.sync_moved_makeup_end()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  period public.student_enrollments%rowtype;
  last_date date;
begin
  select * into period from public.student_enrollments
    where id = new.enrollment_id and organization_id = new.organization_id
      and student_id = new.student_id and status in ('active','completed') for update;
  if not found then return new; end if;
  select max(lesson_date) into last_date from public.student_compensation_lessons
    where enrollment_id = period.id and organization_id = period.organization_id
      and student_id = period.student_id and status = 'planned';
  -- Preserve independent extensions unless the replaced appointment set the date.
  if period.compensation_end_date = old.lesson_date or period.compensation_end_date is null
     or last_date > period.compensation_end_date then
    update public.student_enrollments
      set compensation_end_date = greatest(period.planned_end_date,last_date), updated_at = now()
      where id = period.id and compensation_end_date is distinct from greatest(period.planned_end_date,last_date);
  end if;
  return new;
end $function$;
