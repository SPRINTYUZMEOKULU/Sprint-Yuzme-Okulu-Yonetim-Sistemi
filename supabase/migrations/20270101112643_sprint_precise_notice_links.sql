create or replace function private.sprint_notice_link(n public.system_notifications) returns text
language plpgsql stable security invoker set search_path='' as $$
declare dest text:=n.target_path; anchor text; daykey text:=n.metadata->>'lessonDate';
begin
 if n.student_id is not null and split_part(split_part(dest,'?',1),'#',1)='/ogrenciler/'||n.student_id::text and strpos(dest,'#')=0 then
 anchor:=case
 when n.notification_type in ('attendance_absent','consecutive_absence','first_lesson_absent','first_lesson_attended','first_lesson_excused') then 'yoklama'
 when n.notification_type in ('compensation_approved','lesson_adjustment_rejected') then 'ders-hareketleri'
 when n.notification_type in ('payment_received','cash_handover_approved','student_obligation_created') then 'odeme'
 when n.notification_type in ('registration_renewed','registration_completed','legacy_transfer_completed','student_status_approved','enrollment_freeze_approved') then 'kurs-kaydi'
 when n.notification_type in ('registration_note_reminder','student_note_reminder') then 'notlar' end;
 return dest||coalesce('#'||anchor,'');
 elsif dest='/onay-merkezi' and n.source_type='approval_request' and n.source_id is not null then
 return dest||'?status='||case n.notification_type when 'approval_approved' then 'approved' when 'approval_rejected' then 'rejected' else 'pending' end||'&requestId='||n.source_id::text;
 elsif dest='/personel-puantaj' and n.notification_type in ('staff_session_missing','staff_session_30m') and daykey ~ '^\d{4}-\d{2}-\d{2}$' then
 return dest||'?bolum=attendance&date='||daykey;
 end if;
 return dest;
end $$;
create or replace function private.sprint_route_notice() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.target_path:=private.sprint_notice_link(new);return new;end $$;
drop trigger if exists sprint_route_notice on public.system_notifications;
create trigger sprint_route_notice before insert or update of target_path on public.system_notifications for each row execute function private.sprint_route_notice();
update public.system_notifications n set target_path=private.sprint_notice_link(n) where target_path is distinct from private.sprint_notice_link(n);