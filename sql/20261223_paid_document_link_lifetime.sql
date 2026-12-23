alter table public.payment_document_requests add column link_renewed_at timestamptz;
create function public.sprint_link_lifetime() returns trigger language plpgsql set search_path='' as $$
declare issued timestamptz:=now(); rotate boolean:=false;
begin
 if TG_OP='UPDATE' then
   rotate:=old.public_token is distinct from new.public_token;
   if rotate then new.link_renewed_at:=issued;
   elsif old.status='payment_received' or old.expires_at<=issued then return new;
   end if;
 end if;
 if new.customer_completed_at is not null or new.customer_consent_at is not null or new.document_status<>'not_created' or new.document_number is not null or new.provider_document_id is not null then return new; end if;
 if new.status='payment_received' and new.payment_id is not null and exists(
 select from public.student_payments p where p.id=new.payment_id and p.organization_id=new.organization_id and p.student_id=new.student_id and p.enrollment_id=new.enrollment_id and p.amount=new.expected_amount and p.payment_method in ('bank_transfer','eft') and p.cancelled_at is null and p.payment_status='received' and p.currency='TRY') then
 new.expires_at:=issued+interval '30 days';
 elsif (TG_OP='INSERT' or rotate) and new.status='waiting_customer' and new.payment_id is null then
 new.expires_at:=least(new.expires_at,issued+interval '7 days');
 end if;
 return new;
end $$;
revoke all on function public.sprint_link_lifetime() from public,anon,authenticated;
create trigger sprint_link_lifetime before insert or update of public_token,status,payment_id on public.payment_document_requests for each row execute function public.sprint_link_lifetime();
with extended as (
 update public.payment_document_requests r set expires_at=r.created_at+interval '30 days'
 from public.student_payments p where p.id=r.payment_id and p.organization_id=r.organization_id and p.student_id=r.student_id and p.enrollment_id=r.enrollment_id and p.amount=r.expected_amount and p.payment_method in ('bank_transfer','eft') and p.cancelled_at is null and p.payment_status='received' and p.currency='TRY'
 and r.status='payment_received' and r.document_status='not_created' and r.document_number is null and r.provider_document_id is null
 and r.customer_completed_at is null and r.customer_consent_at is null and r.expires_at>now() and r.expires_at<r.created_at+interval '30 days'
 and not exists(select from public.esmm_issue_approvals a where a.request_id=r.id)
 and not exists(select from public.manual_esmm_reconciliation a where a.payment_id=p.id)
 returning r.organization_id,r.id,r.expires_at
)
insert into public.audit_logs(organization_id,action_key,action_label,entity_type,entity_id,metadata)
select organization_id,'extend_paid_document_link','Tahsil edilmiş belge bağlantısının süresi 30 güne çıkarıldı','payment_document_requests',id::text,jsonb_build_object('expires_at',expires_at) from extended;