alter table public.approval_requests add column if not exists staff_note text;
alter table public.lesson_adjustment_requests
  add column if not exists staff_note text,
  add column if not exists cancelled_by uuid,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_note text;

create function public.follow_up_locked_approval(
  p_actor uuid, p_request uuid, p_source text, p_action text, p_note text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor public.profiles%rowtype;
  snapshot jsonb;
  student_id uuid;
  title text;
  decided_at timestamptz := now();
begin
  select * into actor from public.profiles where id = p_actor and is_active;
  if actor.organization_id is null or actor.role::text not in ('owner', 'admin') then
    raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode = '42501';
  end if;
  if p_action not in ('note', 'cancel') or nullif(btrim(p_note), '') is null then
    raise exception 'Geçerli bir işlem ve açıklama gerekiyor.' using errcode = '22023';
  end if;

  -- The existing approval RPCs lock the same rows before applying their effects.
  if p_source = 'approval_request' then
    select to_jsonb(r) into snapshot from public.approval_requests r
    where r.id = p_request and r.organization_id = actor.organization_id and r.request_type = 'enrollment_freeze'
    for update;
  elsif p_source = 'lesson_adjustment' then
    select to_jsonb(r) into snapshot from public.lesson_adjustment_requests r
    where r.id = p_request and r.organization_id = actor.organization_id and r.request_type = 'individual_compensation'
    for update;
  end if;
  if snapshot is null then
    raise exception 'İşlem için uygun talep bulunamadı.' using errcode = 'P0002';
  end if;
  if snapshot->>'status' <> 'pending' then
    raise exception 'Bu talep daha önce işlenmiş.' using errcode = '40001';
  end if;

  if p_source = 'approval_request' then
    if p_action = 'note' then
      update public.approval_requests set staff_note = p_note where id = p_request;
    else
      update public.approval_requests set status = 'cancelled', review_note = p_note,
        reviewed_by = actor.id, reviewed_by_name = actor.full_name, reviewed_at = decided_at
      where id = p_request;
    end if;
  elsif p_action = 'note' then
    update public.lesson_adjustment_requests set staff_note = p_note where id = p_request;
  else
    update public.lesson_adjustment_requests set status = 'cancelled', cancellation_note = p_note,
      cancelled_by = actor.id, cancelled_at = decided_at
    where id = p_request;
  end if;

  student_id := (snapshot->>'student_id')::uuid;
  title := case p_action when 'note' then 'Yönetici notu kaydedildi' else 'Talep iptal edildi' end;

  if p_action = 'cancel' then
    insert into public.approval_history (
      organization_id, student_id, source_type, source_id, action_type, decision,
      reason, decision_note, requested_by, requested_at, decided_by, decided_at, snapshot
    ) values (
      actor.organization_id, student_id, p_source, p_request, snapshot->>'request_type', 'cancelled',
      snapshot->>'reason', p_note, (snapshot->>'requested_by')::uuid,
      coalesce((snapshot->>'requested_at')::timestamptz, (snapshot->>'created_at')::timestamptz),
      actor.id, decided_at, snapshot
    );
  end if;

  if student_id is not null then
    insert into public.student_activity_logs (
      organization_id, student_id, activity_type, title, description, source_type, source_id, performed_by, performed_at
    ) values (
      actor.organization_id, student_id,
      case p_action when 'note' then 'approval_note' else 'approval_cancelled' end,
      title, p_note, p_source, p_request, actor.id, decided_at
    );
  end if;

  return jsonb_build_object('student_id', student_id, 'requested_by', snapshot->>'requested_by', 'title', title);
end;
$$;

revoke all on function public.follow_up_locked_approval(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.follow_up_locked_approval(uuid, uuid, text, text, text) to service_role;
