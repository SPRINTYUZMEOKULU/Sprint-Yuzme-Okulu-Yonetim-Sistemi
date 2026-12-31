-- REVIEW ONLY: transactional backend candidate for proposed manual and group completion.
-- No screen or live data changes; requires staging test and approval of the existing-card action.
begin;
create or replace function public.complete_verified_reserved_makeup(p_reservation uuid,p_date date,p_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor public.profiles%rowtype; source public.student_activity_logs%rowtype;
 e public.student_enrollments%rowtype; makeup public.student_compensation_lessons%rowtype;
 candidates integer; source_date date; source_group uuid;
 original jsonb;
begin
 select * into actor from public.profiles where id=auth.uid() and is_active;
 if actor.id is null or actor.organization_id is null or actor.role::text not in ('owner','admin','branch_manager') then
  raise exception 'Telafi tamamlama yetkisi gerekiyor.' using errcode='42501';
 end if;
 if p_date is null or p_date>(now() at time zone 'Europe/Istanbul')::date or length(trim(coalesce(p_note,'')))<3 then
  raise exception 'Gerçekleşen telafi tarihi ve açıklaması zorunludur.';
 end if;
 select * into source from public.student_activity_logs where id=p_reservation and organization_id=actor.organization_id
  and activity_type='lesson_cancellation_compensation' and new_value->>'compensation_mode'='reserve' for update;
 if not found then raise exception 'Kaynak telafi hakkı bulunamadı.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(concat(actor.organization_id,source.student_id,'compensation_plan'),0));
 source_date:=(source.old_value->>'cancelled_lesson_date')::date;
 source_group:=(source.new_value->>'group_id')::uuid;
 if p_date<=source_date then raise exception 'Telafi, iptal edilen eğitimden sonra gerçekleşmiş olmalıdır.'; end if;
 if not exists(select 1 from public.students s where s.id=source.student_id and s.organization_id=actor.organization_id and not s.is_deleted) then
  raise exception 'Kursiyer bulunamadı.';
 end if;
 -- A retry for exactly the same source and date is harmless; never consume another right.
 if nullif(source.new_value->>'compensation_date','') is not null then
  select * into makeup from public.student_compensation_lessons c where c.id=(source.new_value->>'compensation_id')::uuid and c.organization_id=actor.organization_id and c.student_id=source.student_id;
  if makeup.status='completed' and makeup.lesson_date=p_date then return jsonb_build_object('ok',true,'duplicate',true,'id',makeup.id); end if;
  raise exception 'Bu hak daha önce planlanmış veya tamamlanmış; mevcut kaydı kontrol edin.';
 end if;
 select count(*) into candidates from public.student_enrollments n
 where n.organization_id=actor.organization_id and n.student_id=source.student_id and n.group_id=source_group
  and source_date between n.start_date and n.planned_end_date and n.status in ('active','completed')
  and (not coalesce(n.start_confirmation_required,false) or n.actual_started_at is not null);
 if candidates<>1 then raise exception 'Kaynak dönem tekil olarak doğrulanamadı.'; end if;
 select * into e from public.student_enrollments n where n.organization_id=actor.organization_id and n.student_id=source.student_id and n.group_id=source_group
  and source_date between n.start_date and n.planned_end_date and n.status in ('active','completed')
  and (not coalesce(n.start_confirmation_required,false) or n.actual_started_at is not null) for update;
 if exists(select 1 from public.student_compensation_lessons c where c.organization_id=actor.organization_id and c.student_id=source.student_id
   and c.lesson_date=p_date and c.status in ('planned','completed')) then
  raise exception 'Bu tarihte başka telafi mevcut; çift hak düşümü engellendi.';
 end if;
 if exists(select 1 from public.attendance_records a where a.organization_id=actor.organization_id and a.student_id=source.student_id
   and a.lesson_date=p_date and a.status in ('present','absent','excused','compensation')) then
  raise exception 'Bu tarihte yoklama var; mevcut seansla eşleştirme gerekir.';
 end if;
 -- Explicit administrative confirmation, not fabricated attendance.
 insert into public.student_compensation_lessons(organization_id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status,note,created_by,completed_by,completed_at)
 values(actor.organization_id,source.student_id,e.id,source_group,null,p_date,'completed',left(trim(p_note),1000),actor.id,actor.id,now()) returning * into makeup;
 original:=source.new_value;
 update public.student_activity_logs set new_value=original||jsonb_build_object('compensation_date',p_date,'compensation_id',makeup.id,'completion_method','manual_verified','completed_by',actor.id,'completed_at',now())
  where id=source.id and organization_id=actor.organization_id;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,old_value,new_value,source_type,source_id,performed_by)
 values(actor.organization_id,source.student_id,'compensation_manually_completed','Telafi tamamlandı',left(trim(p_note),1000),jsonb_build_object('reservation_id',source.id,'original_reservation',original),to_jsonb(makeup),'student_compensation_lessons',makeup.id,actor.id);
 -- Do not modify the normal package, payment, or attendance. Never send a message automatically.
 update public.message_logs set status='cancelled' where organization_id=actor.organization_id and student_id=source.student_id
  and template_key='lesson_cancellation_compensation' and status='prepared'
  and metadata->>'source_schedule_id'=source.source_id::text and metadata->>'cancelled_date'=source_date::text;
 return jsonb_build_object('ok',true,'duplicate',false,'id',makeup.id);
end $$;
revoke all on function public.complete_verified_reserved_makeup(uuid,date,text) from public,anon;
grant execute on function public.complete_verified_reserved_makeup(uuid,date,text) to authenticated;

-- All-or-nothing group close, only for the exact reserved rights selected by an administrator.
-- No attendance status is invented for pupils without attendance records.
create or replace function public.complete_verified_reserved_makeup_batch(p_reservations uuid[],p_date date,p_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare id uuid; result jsonb; completed integer:=0; duplicates integer:=0;
begin
 if coalesce(cardinality(p_reservations),0) not between 1 and 100 then raise exception '1–100 telafi kaydı seçiniz.'; end if;
 for id in select distinct unnest(p_reservations) order by 1 loop
  result:=public.complete_verified_reserved_makeup(id,p_date,p_note);
  if (result->>'duplicate')::boolean then duplicates:=duplicates+1; else completed:=completed+1; end if;
 end loop;
 return jsonb_build_object('ok',true,'completed',completed,'duplicates',duplicates);
end $$;
revoke all on function public.complete_verified_reserved_makeup_batch(uuid[],date,text) from public,anon;
grant execute on function public.complete_verified_reserved_makeup_batch(uuid[],date,text) to authenticated;
rollback;
