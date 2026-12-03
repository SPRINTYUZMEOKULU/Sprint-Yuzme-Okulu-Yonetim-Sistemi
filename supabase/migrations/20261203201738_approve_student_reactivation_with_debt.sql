create unique index if not exists one_pending_activation_request_per_student
  on public.student_status_change_requests (organization_id, student_id)
  where status = 'pending' and request_type = 'activate';

create or replace function public.guard_student_registration_payment()
returns trigger language plpgsql security invoker
set search_path = pg_catalog, public, pg_temp as $$
declare v_summary record; v_due numeric;
begin
 if tg_op='UPDATE' then
   -- A status or profile edit cannot silently erase a payment restriction.
   new.registration_payment_hold:=old.registration_payment_hold;
 else
   -- Re-applications reuse the restriction for a reliably matched identity.
   select s.registration_payment_hold into new.registration_payment_hold
   from public.students s
   where s.organization_id=new.organization_id and not coalesce(s.is_deleted,false)
     and s.registration_payment_hold is not null
     and ((nullif(btrim(new.national_id),'') is not null and s.national_id=new.national_id)
       or (new.birth_date is not null and s.birth_date=new.birth_date
         and lower(btrim(s.first_name))=lower(btrim(new.first_name))
         and lower(btrim(s.last_name))=lower(btrim(new.last_name))))
     and public.registration_hold_remaining(s.registration_payment_hold,s.organization_id)>0
   order by s.created_at desc limit 1;
 end if;

 if new.status='passive' and new.registration_payment_hold is null then
   select * into v_summary from public.student_payment_summary where student_id=new.id;
   if found and v_summary.outstanding_balance>0 then
     new.registration_payment_hold:=jsonb_build_object('student_id',new.id,
       'enrollment_id',v_summary.active_enrollment_id,'package_amount',v_summary.total_amount,
       'captured_at',now(),'reason','Önceki kayıt döneminden kalan ödeme tamamlanmalıdır.');
   end if;
 end if;
 v_due:=public.registration_hold_remaining(new.registration_payment_hold,new.organization_id);
 -- Preserve the debt on an approved active student and keep ordinary edits usable.
 if new.status='active' and coalesce(v_due,0)>0
   and not (tg_op='UPDATE' and new.organization_id=old.organization_id and (
     old.status='active' or (
       old.status in ('passive','pasif') and current_user='service_role'
       and coalesce(current_setting('sprintos.approved_reactivation_student', true), '')=new.id::text
     )
   )) then
   raise exception 'Önceki dönemden % TL borç bulunmaktadır. Ödeme tamamlanmadan aktife alma veya yeni kayıt yapılamaz.',v_due using errcode='P0001';
 end if;
 -- A settled restriction is cleared only during an explicit status change.
 if new.registration_payment_hold is not null and coalesce(v_due,0)<=0 then
   new.registration_payment_hold:=null;
 end if;
 return new;
end $$;
create or replace function public.decide_student_status(
  p_actor uuid, p_request uuid, p_action text, p_review text, p_confirmed_debt numeric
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

  if decision = 'rejected' and request_row.request_type = 'activate'
    and nullif(btrim(p_review), '') is null then
    raise exception 'Reddetme gerekçesi zorunludur.' using errcode = '22023';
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
      outstanding := coalesce(public.student_registration_payment_due(student.id), 0);
      if request_row.request_type = 'activate'
        and coalesce(student.status, '') not in ('passive', 'pasif') then
        raise exception 'Kursiyerin durumu değişti. Talebi tekrar inceleyin.' using errcode = '40001';
      end if;
      if outstanding > 0 then
        if request_row.request_type is distinct from 'activate'
          or p_confirmed_debt is distinct from outstanding then
          return jsonb_build_object('outstanding', outstanding);
        end if;
        perform set_config('sprintos.approved_reactivation_student', student.id::text, true);
        snapshot := snapshot || jsonb_build_object('outstanding_at_approval', outstanding);
      end if;
      activity_title := 'Öğrenci aktif hale getirildi';
    else
      activity_title := 'Öğrenci pasife alındı';
    end if;

    update public.students set status = target_status
    where id = student.id and organization_id = actor.organization_id;
    if target_status = 'active' and outstanding > 0 then
      perform set_config('sprintos.approved_reactivation_student', '', true);
    end if;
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

revoke all on function public.decide_student_status(uuid, uuid, text, text, numeric) from public, anon, authenticated;
grant execute on function public.decide_student_status(uuid, uuid, text, text, numeric) to service_role;

-- Preserve the existing endpoint contract for callers that do not confirm debt.
create or replace function public.decide_student_status(
  p_actor uuid, p_request uuid, p_action text, p_review text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select public.decide_student_status(p_actor, p_request, p_action, p_review, null::numeric);
$$;
