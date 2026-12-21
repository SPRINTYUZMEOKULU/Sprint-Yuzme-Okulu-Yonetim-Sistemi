alter table public.payment_document_requests add column if not exists form_opened_at timestamptz;
create or replace function public.sprint_document_completed_notice() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.system_notifications
    (organization_id,recipient_profile_id,recipient_user_id,notification_type,category,title,body,message,priority,severity,student_id,source_type,source_id,target_path,event_key)
  select new.organization_id,p.id,p.id,'payment_form_completed','finance','Belge bilgileri tamamlandı',
    'Güvenli ödeme formu incelemeye hazır.','Güvenli ödeme formu incelemeye hazır.','normal','success',new.student_id,'payment_document_request',new.id,
    '/odeme-bilgileri/belgeler?requestId=' || new.id::text,'payment_form_completed:' || new.id::text || ':' || p.id::text
  from public.profiles p where p.organization_id=new.organization_id and p.is_active and p.role in ('owner','admin');
  return new;
end;
$$;
revoke execute on function public.sprint_document_completed_notice() from public,anon,authenticated;
drop trigger if exists sprint_document_completed on public.payment_document_requests;
create trigger sprint_document_completed after update of customer_completed_at on public.payment_document_requests
for each row when (old.customer_completed_at is null and new.customer_completed_at is not null and new.customer_consent_at is not null)
execute function public.sprint_document_completed_notice();