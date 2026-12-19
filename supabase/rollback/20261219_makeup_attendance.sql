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
 )
 update public.student_enrollments e
 set used_lessons=c.new_used_lessons, updated_at=now()
 from calculated c where e.id=c.id and e.used_lessons is distinct from c.new_used_lessons;
 get diagnostics changed=row_count;

 update public.student_compensation_lessons c
 set status='completed',completed_at=now(),updated_at=now()
 where c.organization_id=p_organization_id and c.status='planned'
   and (
     c.lesson_date < (now() at time zone 'Europe/Istanbul')::date
     or (c.lesson_date=(now() at time zone 'Europe/Istanbul')::date
       and exists(select 1 from public.lesson_schedules s
         where s.id=c.target_schedule_id and s.organization_id=c.organization_id
           and s.group_id=c.target_group_id
           and s.end_time <= (now() at time zone 'Europe/Istanbul')::time))
   );
 return changed;
end
$function$
;
CREATE OR REPLACE FUNCTION public.sync_compensation_from_attendance()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if old.status in ('compensation', 'present', 'absent', 'excused') then
      update public.student_compensation_lessons c
      set status = 'planned', completed_at = null, completed_by = null, updated_at = now()
      where c.organization_id = old.organization_id
        and c.student_id = old.student_id
        and c.lesson_date = old.lesson_date
        and c.target_group_id = old.group_id
        and (c.target_schedule_id is null or c.target_schedule_id = old.schedule_id)
        and c.status = 'completed'
        and not exists (
          select 1 from public.attendance_records a
          where a.organization_id = c.organization_id and a.student_id = c.student_id
            and a.lesson_date = c.lesson_date and a.group_id = c.target_group_id
            and (c.target_schedule_id is null or a.schedule_id = c.target_schedule_id)
            and a.status in ('compensation', 'present', 'absent', 'excused')
        );
    end if;
  end if;
  if tg_op <> 'DELETE' then
    if new.status in ('compensation', 'present', 'absent', 'excused') then
      update public.student_compensation_lessons c
      set status = 'completed', completed_at = coalesce(c.completed_at, new.updated_at, now()),
          completed_by = coalesce(c.completed_by, new.updated_by, new.recorded_by), updated_at = now()
      where c.organization_id = new.organization_id
        and c.student_id = new.student_id
        and c.lesson_date = new.lesson_date
        and c.target_group_id = new.group_id
        and (c.target_schedule_id is null or c.target_schedule_id = new.schedule_id)
        and c.status = 'planned';
    end if;
    return new;
  end if;
  return old;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.request_individual_compensation(p_actor uuid, p_student uuid, p_count integer, p_reason text, p_description text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare actor public.profiles%rowtype; s public.students%rowtype; r public.lesson_adjustment_requests%rowtype;
begin
 select * into actor from public.profiles where id=p_actor and is_active;
 if actor.id is null or actor.role::text not in ('owner','admin','branch_manager','registration_staff','accounting','coach') then raise exception 'Yetkisiz işlem.' using errcode='42501'; end if;
 select * into s from public.students where id=p_student and organization_id=actor.organization_id and not is_deleted;
 if s.id is null then raise exception 'Öğrenci bulunamadı.'; end if;
 if p_count is null or p_count not between 1 and 20 or length(btrim(coalesce(p_reason,''))) not between 1 and 250 then raise exception 'Telafi sayısı veya gerekçe geçersiz.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(concat(actor.organization_id,p_student,'individual_compensation'),0));
 select * into r from public.lesson_adjustment_requests where organization_id=actor.organization_id and student_id=p_student and request_type='individual_compensation' and status='pending' order by requested_at desc limit 1;
 if found then return jsonb_build_object('ok',true,'duplicate',true,'request',to_jsonb(r)); end if;
 insert into public.lesson_adjustment_requests(organization_id,request_type,student_id,branch_id,lesson_count,reason,description,status,requested_by)
 values(actor.organization_id,'individual_compensation',p_student,s.branch_id,p_count,btrim(p_reason),nullif(btrim(p_description),''),'pending',p_actor) returning * into r;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,source_type,source_id,performed_by)
 values(actor.organization_id,p_student,'compensation_requested','Bireysel telafi onay bekliyor',p_count||' ders · '||p_reason,'lesson_adjustment',r.id,p_actor);
 return jsonb_build_object('ok',true,'duplicate',false,'request',to_jsonb(r));
end $function$
;
