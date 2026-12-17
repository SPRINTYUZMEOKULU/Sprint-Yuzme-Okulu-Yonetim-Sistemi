-- Reconcile by source, never by who opened the notice. Do not change business records.
create or replace function private.reconcile_finished_notifications()
returns integer
language sql
security invoker
set search_path = ''
as $$
  with finished as (
    select n.id,n.organization_id
    from public.system_notifications n
    where n.is_read is false and (
      (n.source_type='student_status' and n.notification_type='student_status_requested'
       and exists (select 1 from public.student_status_change_requests r
         where r.organization_id=n.organization_id and r.id=n.source_id
           and r.status in ('approved','rejected','cancelled')))
      or (n.source_type='approval_request' and n.notification_type in
          ('payment_cancel_requested','payment_due_date_change_requested','pre_registration_close_requested','enrollment_freeze_requested')
       and exists (select 1 from public.approval_requests r
         where r.organization_id=n.organization_id and r.id=n.source_id
           and r.status in ('approved','rejected','cancelled')))
      or (n.source_type='lesson_adjustment' and n.notification_type='individual_compensation_requested'
       and exists (select 1 from public.lesson_adjustment_requests r
         where r.organization_id=n.organization_id and r.id=n.source_id
           and r.status in ('approved','rejected','cancelled')))
      or (n.source_type='guardian_request' and n.notification_type='guardian_request_created'
       and exists (select 1 from public.guardian_requests r
         where r.organization_id=n.organization_id and r.id=n.source_id
           and r.status in ('answered','resolved','rejected','archived')))
      or (n.source_type='attendance_reminder' and n.notification_type='attendance_reminder'
       and exists (select 1 from public.alerts a
         where a.organization_id=n.organization_id and a.id=n.source_id
           and a.alert_type='attendance_reminder' and a.status='completed'))
      or (n.source_type='lesson_schedule' and n.notification_type in ('staff_session_missing','staff_session_30m')
       and n.entity_type='staff' and exists (select 1 from public.staff_checkins c
         where c.organization_id=n.organization_id and c.staff_id::text=n.entity_id
           and c.schedule_id=n.source_id and c.lesson_date::text=n.metadata->>'lessonDate'
           and c.checked_in_at is not null))
      or (n.source_id=n.student_id and
          ((n.source_type='web_pre_registration' and n.notification_type='new_pre_registration')
            or (n.source_type='student' and n.notification_type='registration_completion_required'))
       and exists (select 1 from public.students s
         where s.organization_id=n.organization_id and s.id=n.student_id
           and s.status in ('active','passive','registration_declined')))
      or n.event_key='shared_notification_task_completed'
    )
  ), closed as (
    update public.system_notifications n
       set is_read=true, read_at=now(),
           metadata=coalesce(n.metadata,'{}'::jsonb) || jsonb_build_object('resolved_reason','source_completed','resolved_at',now())
      from finished f where f.id=n.id and f.organization_id=n.organization_id and n.is_read is false
    returning n.id
  )
  select count(*)::integer from closed;
$$;
revoke all on function private.reconcile_finished_notifications() from public, anon, authenticated;
select private.reconcile_finished_notifications();
select cron.schedule('sprint-close-finished-notifications','* * * * *','select private.reconcile_finished_notifications()');
