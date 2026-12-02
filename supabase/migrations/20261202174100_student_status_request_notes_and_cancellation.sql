alter table public.student_status_change_requests
  add column if not exists staff_note text;

alter table public.approval_history
  drop constraint approval_history_decision_check,
  add constraint approval_history_decision_check
    check (decision in ('approved', 'rejected', 'cancelled'));

create or replace function public.decide_student_status(
  p_actor uuid, p_request uuid, p_action text, p_review text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor public.profiles%rowtype;
  request_row public.student_status_change_requests%rowtype;
  student public.students%rowtype;
  decision text;
  target_status text;
  decided_at timestamptz := now();
  outstanding numeric;
  activity_title text;
  snapshot jsonb;
begin
  select * into actor from public.profiles where id = p_actor and is_active;
  if actor.organization_id is null or actor.role::text not in ('owner', 'admin') then
    raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode = '42501';
  end if;

  decision := case p_action when 'approve' then 'approved' when 'reject' then 'rejected' when 'cancel' then 'cancelled' when 'note' then 'noted' end;
  if decision is null then
    raise exception 'Geçersiz işlem.' using errcode = '22023';
  end if;

  select * into request_row
  from public.student_status_change_requests
  where id = p_request and organization_id = actor.organization_id
  for update;
  if not found then
    raise exception 'Öğrenci durum talebi bulunamadı.' using errcode = 'P0002';
  end if;
  if request_row.status <> 'pending' then
    raise exception 'Bu talep daha önce işlenmiş.' using errcode = '40001';
  end if;

  if decision in ('cancelled', 'noted') and nullif(btrim(p_review), '') is null then
    raise exception 'Lütfen bir açıklama yazın.' using errcode = '22023';
  end if;

  if decision = 'noted' then
    update public.student_status_change_requests
    set staff_note = p_review
    where id = request_row.id and organization_id = actor.organization_id;

    insert into public.student_activity_logs (
      organization_id, student_id, activity_type, title, description,
      source_type, source_id, performed_by, performed_at
    ) values (
      actor.organization_id, request_row.student_id, 'approval_note', 'Talebe yönetici notu eklendi', p_review,
      'student_status', request_row.id, actor.id, decided_at
    );

    return jsonb_build_object(
      'student_id', request_row.student_id, 'title', 'Yönetici notu kaydedildi'
    );
  end if;

  snapshot := to_jsonb(request_row);
  activity_title := case decision
    when 'cancelled' then 'Öğrenci durum talebi iptal edildi'
    else 'Öğrenci durum talebi reddedildi'
  end;
  if decision = 'approved' then
    target_status := coalesce(
      nullif(btrim(coalesce(request_row.requested_status, request_row.new_status)), ''),
      case request_row.request_type when 'deactivate' then 'passive' when 'activate' then 'active' end
    );
    if target_status is null or target_status not in ('active', 'passive') then
      raise exception 'Talep edilen öğrenci durumu geçersiz.' using errcode = '22023';
    end if;

    select * into student from public.students
    where id = request_row.student_id and organization_id = actor.organization_id and not is_deleted
    for update;
    if not found then
      raise exception 'Öğrenci bulunamadı.' using errcode = 'P0002';
    end if;

    if target_status = 'active' then
      outstanding := public.student_registration_payment_due(student.id);
      if outstanding > 0 then
        return jsonb_build_object('outstanding', outstanding);
      end if;
      activity_title := 'Öğrenci aktif hale getirildi';
    else
      activity_title := 'Öğrenci pasife alındı';
    end if;

    update public.students set status = target_status
    where id = student.id and organization_id = actor.organization_id;
    snapshot := snapshot || jsonb_build_object('approved_status', target_status, 'approved_by_name', actor.full_name);
  end if;

  update public.student_status_change_requests
  set status = decision, reviewed_by = actor.id, reviewed_at = decided_at, review_note = p_review
  where id = request_row.id and organization_id = actor.organization_id;

  insert into public.approval_history (
    organization_id, student_id, source_type, source_id, action_type, decision,
    reason, decision_note, requested_by, requested_at, decided_by, decided_at, snapshot
  ) values (
    actor.organization_id, request_row.student_id, 'student_status', request_row.id,
    coalesce(request_row.request_type, 'status_change'), decision, request_row.reason,
    p_review, request_row.requested_by, coalesce(request_row.requested_at, request_row.created_at),
    actor.id, decided_at, snapshot
  );

  insert into public.student_activity_logs (
    organization_id, student_id, activity_type, title, description, old_value, new_value,
    source_type, source_id, performed_by, performed_at, approved_by, approved_at
  ) values (
    actor.organization_id, request_row.student_id,
    case decision when 'approved' then 'status_change' when 'cancelled' then 'approval_cancelled' else 'approval_rejected' end,
    activity_title, coalesce(p_review, request_row.reason),
    case when decision = 'approved' then jsonb_build_object('status', student.status) end,
    case when decision = 'approved' then jsonb_build_object('status', target_status) end,
    'student_status', request_row.id, actor.id, decided_at,
    case when decision = 'approved' then actor.id end,
    case when decision = 'approved' then decided_at end
  );

  return jsonb_build_object(
    'student_id', request_row.student_id, 'requested_by', request_row.requested_by,
    'new_status', target_status, 'title', activity_title,
    'student_name', concat_ws(' ', student.first_name, student.last_name)
  );
end;
$$;

revoke all on function public.decide_student_status(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.decide_student_status(uuid, uuid, text, text) to service_role;
