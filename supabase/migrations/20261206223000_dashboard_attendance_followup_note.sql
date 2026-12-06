create or replace function public.change_attendance_followup_note(
  p_actor uuid, p_student uuid, p_note uuid, p_body text
)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  actor public.profiles%rowtype;
  followup public.alerts%rowtype;
  note public.student_notes%rowtype;
  event_title text;
begin
  select * into actor from public.profiles where id = p_actor and is_active;
  if actor.id is null or actor.role::text not in ('owner','admin','branch_manager','registration_staff','accounting','coach') then
    raise exception 'Yetkisiz işlem.' using errcode = '42501';
  end if;

  select * into followup from public.alerts
  where organization_id = actor.organization_id and source_table = 'student_notes'
    and source_id = p_note and alert_type = 'attendance_reminder'
  for update;
  if followup.id is null or followup.status::text not in ('open','in_progress') then
    raise exception 'Açık takip bulunamadı.';
  end if;
  if actor.role::text = 'coach' and followup.assigned_to is distinct from p_actor then
    raise exception 'Bu takip size ait değil.' using errcode = '42501';
  end if;

  select * into note from public.student_notes
  where id = p_note and student_id = p_student and organization_id = actor.organization_id;
  if note.id is null then raise exception 'Takip notu bulunamadı.'; end if;

  if p_body is null then
    delete from public.student_activity_logs
    where organization_id = actor.organization_id and student_id = p_student
      and source_type = 'student_note' and source_id = p_note and activity_type = 'student_note_reminder';
    update public.system_notifications set is_read = true, read_at = now()
    where organization_id = actor.organization_id and student_id = p_student
      and (entity_id::text = p_note::text or (source_type = 'student_note' and source_id::text = p_note::text));
    delete from public.alerts where id = followup.id;
    delete from public.student_notes where id = p_note;
    event_title := 'Öğrenci notu silindi';
  else
    if length(btrim(p_body)) not between 1 and 4000 then raise exception 'Not alanını kontrol edin.'; end if;
    update public.student_notes set body = btrim(p_body) where id = p_note;
    update public.alerts set description = btrim(p_body), updated_at = now() where id = followup.id;
    update public.student_activity_logs set description = btrim(p_body)
    where organization_id = actor.organization_id and student_id = p_student
      and source_type = 'student_note' and source_id = p_note and activity_type = 'student_note_reminder';
    event_title := 'Öğrenci notu güncellendi';
  end if;

  if p_body is null then
    insert into public.student_timeline_events(organization_id,student_id,event_type,title,created_by)
    values(actor.organization_id,p_student,'note_deleted',event_title,p_actor);
  else
    insert into public.student_timeline_events(organization_id,student_id,event_type,title,description,created_by)
    values(actor.organization_id,p_student,'note_updated',event_title,btrim(p_body),p_actor);
  end if;
end;
$$;

revoke all on function public.change_attendance_followup_note(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.change_attendance_followup_note(uuid,uuid,uuid,text) to service_role;
