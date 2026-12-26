create or replace function public.sprint_regular_lesson_students(p_org uuid,p_day date,p_students uuid[])
returns table(student_id uuid) language sql stable security definer set search_path='' as $$
 select distinct n.student_id from public.student_enrollments n
 join public.lesson_schedules s on s.organization_id=n.organization_id and s.group_id=n.group_id
 join public.training_groups g on g.id=s.group_id and g.organization_id=s.organization_id and g.is_active
 where n.organization_id=p_org and n.student_id=any(p_students)
 and n.status in ('active','scheduled') and p_day between n.start_date and n.planned_end_date
 and s.is_active and s.makeup_date is null and s.weekday%7=extract(dow from p_day)::int
 and (coalesce(cardinality(n.lesson_weekdays),0)=0 or extract(isodow from p_day)::int=any(n.lesson_weekdays)
 or (extract(dow from p_day)=0 and 0=any(n.lesson_weekdays)))
 and not exists(select 1 from public.student_activity_logs l where l.organization_id=n.organization_id
 and l.source_id=s.id and l.activity_type='lesson_cancellation_compensation' and l.old_value->>'cancelled_lesson_date'=p_day::text);
$$;
revoke all on function public.sprint_regular_lesson_students(uuid,date,uuid[]) from public,anon,authenticated;
grant execute on function public.sprint_regular_lesson_students(uuid,date,uuid[]) to service_role;
create or replace function public.sprint_check_regular_lesson_day() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.organization_id <> '2aa21b5f-ba88-484e-b450-e50bcc7f2f7d' or new.status <> 'planned' or new.lesson_date is null then return new; end if;
 if tg_op='UPDATE' and old.status='planned' and old.lesson_date=new.lesson_date and old.student_id=new.student_id and old.target_schedule_id is not distinct from new.target_schedule_id then return new; end if;
 if exists(select 1 from public.sprint_regular_lesson_students(new.organization_id,new.lesson_date,array[new.student_id])) then
 raise exception 'Öğrencinin o gün normal dersi var. Telafi için başka bir gün seçin.';
 end if;
 return new;
end; $$;
revoke all on function public.sprint_check_regular_lesson_day() from public,anon,authenticated;
create trigger sprint_regular_day_guard before insert or update of status,lesson_date,student_id,target_schedule_id on public.student_compensation_lessons for each row execute function public.sprint_check_regular_lesson_day();