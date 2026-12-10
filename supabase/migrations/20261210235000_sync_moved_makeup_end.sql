-- Keep active periods aligned with the last pending appointment on moves and cancellations.
create or replace function public.sync_moved_makeup_end()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  period public.student_enrollments%rowtype;
  last_date date;
begin
  select * into period from public.student_enrollments
    where id = new.enrollment_id and organization_id = new.organization_id
      and student_id = new.student_id and status = 'active' for update;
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
end $$;
revoke execute on function public.sync_moved_makeup_end() from public, anon, authenticated;
drop trigger if exists sync_moved_makeup_end on public.student_compensation_lessons;
create trigger sync_moved_makeup_end after update of lesson_date,status on public.student_compensation_lessons
for each row when (old.enrollment_id = new.enrollment_id and old.status = 'planned'
  and (new.status = 'cancelled' or (new.status = 'planned' and old.lesson_date is distinct from new.lesson_date)))
execute function public.sync_moved_makeup_end();

with pending as (
 select e.id, e.compensation_end_date prior, max(c.lesson_date) filter(where c.status='planned') last_date,
   bool_or(c.status='cancelled' and c.lesson_date=e.compensation_end_date) cancelled_end
 from public.student_enrollments e join public.student_compensation_lessons c
   on c.enrollment_id=e.id and c.student_id=e.student_id and c.organization_id=e.organization_id
 where e.status='active' and c.status in ('planned','cancelled')
 group by e.id
)
update public.student_enrollments e
set compensation_end_date=greatest(e.planned_end_date,p.last_date),updated_at=now()
from pending p where e.id=p.id and e.status='active' and e.compensation_end_date is not distinct from p.prior
 and (p.cancelled_end or p.last_date>coalesce(p.prior,e.planned_end_date))
 and e.compensation_end_date is distinct from greatest(e.planned_end_date,p.last_date);
