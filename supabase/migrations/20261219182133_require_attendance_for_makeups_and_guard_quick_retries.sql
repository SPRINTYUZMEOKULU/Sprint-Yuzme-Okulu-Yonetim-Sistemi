do $guard$ begin
 if md5(pg_get_functiondef('public.sync_scheduled_used_lessons(uuid)'::regprocedure))<>'99d22157a07f2ead9889d8a9bccf377d'
 or md5(pg_get_functiondef('public.request_individual_compensation(uuid,uuid,integer,text,text)'::regprocedure))<>'ce69369c4482eb10e994800a949ff76f'
 or md5(pg_get_functiondef('public.sync_compensation_from_attendance()'::regprocedure))<>'381931f594826d707569582d82893afe'
 then raise exception 'Unexpected release. Recheck current definitions.'; end if;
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
        and (c.target_schedule_id = new.schedule_id or
             (c.target_schedule_id is null and c.lesson_date < date '2026-12-20'))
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
 if found then
   if r.lesson_count is distinct from p_count or btrim(r.reason) is distinct from btrim(p_reason)
      or nullif(btrim(r.description),'') is distinct from nullif(btrim(p_description),'') then
     raise exception 'Bu öğrenci için farklı bir telafi talebi bekliyor. Yeni talep kaydedilmedi. Onay Merkezi’ni kontrol edin.';
   end if;
   return jsonb_build_object('ok',true,'duplicate',true,'request',to_jsonb(r));
 end if;
 -- A fast approval can arrive before a double tap retries the same request.
 if exists(select 1 from public.lesson_adjustment_requests x
    where x.organization_id=actor.organization_id and x.student_id=p_student
      and x.request_type='individual_compensation' and x.status='approved'
      and x.requested_at >= statement_timestamp() - interval '60 seconds'
      and x.lesson_count=p_count
      and lower(btrim(x.reason))=lower(btrim(p_reason))
      and nullif(btrim(x.description),'') is not distinct from nullif(btrim(p_description),''))
 then
   raise exception 'Aynı telafi talebi son 60 saniye içinde onaylandı. İkinci kez hak eklenmedi. Onay Merkezi’ni kontrol edin.';
 end if;
 insert into public.lesson_adjustment_requests(organization_id,request_type,student_id,branch_id,lesson_count,reason,description,status,requested_by)
 values(actor.organization_id,'individual_compensation',p_student,s.branch_id,p_count,btrim(p_reason),nullif(btrim(p_description),''),'pending',p_actor) returning * into r;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,source_type,source_id,performed_by)
 values(actor.organization_id,p_student,'compensation_requested','Bireysel telafi onay bekliyor',p_count||' ders · '||p_reason,'lesson_adjustment',r.id,p_actor);
 return jsonb_build_object('ok',true,'duplicate',false,'request',to_jsonb(r));
end $function$
;
-- Run the installed definitions against isolated fixtures only.
create temp table profiles(id uuid,organization_id uuid,is_active boolean,role text) on commit drop;
create temp table students(id uuid,organization_id uuid,is_deleted boolean,branch_id uuid) on commit drop;
create temp table lesson_adjustment_requests(id uuid default gen_random_uuid(),organization_id uuid,request_type text,student_id uuid,branch_id uuid,lesson_count int,reason text,description text,status text,requested_by uuid,requested_at timestamptz default now()) on commit drop;
create temp table student_activity_logs(organization_id uuid,student_id uuid,activity_type text,title text,description text,source_type text,source_id uuid,performed_by uuid) on commit drop;
create temp table student_enrollments(id uuid,organization_id uuid,status text,used_lessons int,updated_at timestamptz) on commit drop;
create temp table student_compensation_lessons(organization_id uuid,student_id uuid,lesson_date date,target_group_id uuid,target_schedule_id uuid,status text,completed_at timestamptz,completed_by uuid,updated_at timestamptz) on commit drop;
create temp table attendance_records(organization_id uuid,student_id uuid,lesson_date date,group_id uuid,schedule_id uuid,status text,updated_at timestamptz,updated_by uuid,recorded_by uuid) on commit drop;
create function pg_temp.scheduled_used_lessons(uuid) returns integer language sql as 'select 2';
do $copy$
declare p regprocedure;
begin
 foreach p in array array['public.sync_scheduled_used_lessons(uuid)'::regprocedure,'public.sync_compensation_from_attendance()'::regprocedure,'public.request_individual_compensation(uuid,uuid,integer,text,text)'::regprocedure] loop
 execute replace(replace(replace(pg_get_functiondef(p),'public.','pg_temp.'),'DEFAULT private.current_user_organization_id()','DEFAULT null'),'(now() at time zone ''Europe/Istanbul'')::date','date ''2026-12-25''');
 end loop;
end $copy$;
create trigger check_sync after insert or update or delete on pg_temp.attendance_records for each row execute function pg_temp.sync_compensation_from_attendance();
do $check$
declare o uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); slot uuid:=gen_random_uuid(); d date:='2026-12-21'; result jsonb; blocked boolean:=false;
begin
 insert into pg_temp.profiles values(a,o,true,'owner');
 insert into pg_temp.students values(s,o,false,g);
 insert into pg_temp.student_enrollments values(s,o,'active',1,null);
 insert into pg_temp.student_compensation_lessons values(o,s,d,g,slot,'planned'),(o,s,d,g,null,'planned'),(o,s,d,g,slot,'cancelled');
 perform pg_temp.sync_scheduled_used_lessons(o);
 if (select used_lessons from pg_temp.student_enrollments)<>2 or exists(select from pg_temp.student_compensation_lessons where status='completed') then raise exception 'timer'; end if;
 insert into pg_temp.attendance_records values(o,s,d,g,gen_random_uuid(),'present',now(),a,a);
 perform pg_temp.sync_scheduled_used_lessons(o);
 if exists(select from pg_temp.student_compensation_lessons where status='completed') then raise exception 'wrong slot'; end if;
 update pg_temp.attendance_records set schedule_id=slot;
 if (select count(*) from pg_temp.student_compensation_lessons where status='completed')<>1 then raise exception 'match'; end if;
 update pg_temp.attendance_records set status='absent';
 if (select count(*) from pg_temp.student_compensation_lessons where status='completed')<>1 then raise exception 'duplicate'; end if;
 delete from pg_temp.attendance_records;
 if exists(select from pg_temp.student_compensation_lessons where status='completed') then raise exception 'undo'; end if;
 insert into pg_temp.attendance_records values(o,s,d+1,g,slot,'compensation',now(),a,a);
 insert into pg_temp.student_compensation_lessons values(o,s,d+1,g,slot,'planned');
 perform pg_temp.sync_scheduled_used_lessons(o);
 if not exists(select from pg_temp.student_compensation_lessons where status='completed' and lesson_date=d+1 and completed_by=a) then raise exception 'late plan'; end if;
 result:=pg_temp.request_individual_compensation(a,s,1,'test',null);
 result:=pg_temp.request_individual_compensation(a,s,1,'test',null);
 if result->>'duplicate' is distinct from 'true' then raise exception 'pending'; end if;
 update pg_temp.lesson_adjustment_requests set status='approved';
 begin
 perform pg_temp.request_individual_compensation(a,s,1,' test ',null);
 exception when raise_exception then if sqlerrm not like 'Aynı telafi%' then raise; end if; blocked:=true; end;
 if not blocked or (select count(*) from pg_temp.lesson_adjustment_requests)<>1 then raise exception 'double approval'; end if;
 update pg_temp.lesson_adjustment_requests set requested_at=now()-interval '61 seconds';
 perform pg_temp.request_individual_compensation(a,s,1,'test',null);
 if (select count(*) from pg_temp.lesson_adjustment_requests)<>2 then raise exception 'retry'; end if;
end $check$;
drop trigger check_sync on pg_temp.attendance_records;
drop function pg_temp.sync_scheduled_used_lessons(uuid), pg_temp.sync_compensation_from_attendance(), pg_temp.request_individual_compensation(uuid,uuid,integer,text,text),pg_temp.scheduled_used_lessons(uuid);