create or replace function private.finished_receipt_history() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.is_read:=true;
 new.read_at:=coalesce(new.read_at,now());
 new.metadata:=coalesce(new.metadata,'{}'::jsonb)||jsonb_build_object('resolved_reason','source_completed','resolved_at',now());
 return new;
end;
$$;
revoke all on function private.finished_receipt_history() from public,anon,authenticated;
create trigger sprint_finished_receipt_history before insert or update of is_read on public.system_notifications for each row when (new.is_read is false and ((new.notification_type='payment_received' and new.event_key='payment_received' and new.source_type='student_payment' and new.title='İşlem tamamlandı · Ödeme kaydedildi') or (new.notification_type='registration_renewed' and new.event_key='student_registration_renewed' and new.source_type='student' and new.title='İşlem tamamlandı · Kayıt yenilendi'))) execute function private.finished_receipt_history();
update public.system_notifications set is_read=false where is_read is false and ((notification_type='payment_received' and event_key='payment_received' and source_type='student_payment' and title='İşlem tamamlandı · Ödeme kaydedildi') or (notification_type='registration_renewed' and event_key='student_registration_renewed' and source_type='student' and title='İşlem tamamlandı · Kayıt yenilendi'));