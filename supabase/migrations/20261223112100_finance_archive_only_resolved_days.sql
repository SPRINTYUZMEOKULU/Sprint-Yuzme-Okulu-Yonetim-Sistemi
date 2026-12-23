create function public.close_resolved_finance_days(p_org uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare lo timestamptz; hi timestamptz:=date_trunc('day',now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul';
begin
 select visible_from into strict lo from public.secure_payment_periods where organization_id=p_org for update;
 if lo is null or hi<=lo or not exists(select 1 from public.payment_document_requests where organization_id=p_org and created_at>=lo and created_at<hi and status='document_sent') then return false; end if;
 if exists(select 1 from public.payment_document_requests r where r.organization_id=p_org and r.created_at>=lo and r.created_at<hi and r.status is distinct from 'cancelled' and
 (r.status is distinct from 'document_sent' or nullif(trim(r.document_number),'') is null or not exists(select 1 from public.esmm_issue_approvals a join public.esmm_provider_ledger l on l.approval_id=a.id and l.organization_id=p_org where a.request_id=r.id and a.organization_id=p_org and a.payment_id=r.payment_id and l.state='gib_accepted' and l.document_number=r.document_number)))
 or exists(select 1 from public.invoice_bank_entries where organization_id=p_org and occurred_at<hi and status='review')
 or exists(select 1 from public.student_payments p where p.organization_id=p_org and p.received_at>=lo and p.received_at<hi and p.cancelled_at is null and p.payment_status='received' and p.payment_method in ('eft','bank_transfer') and not exists(select 1 from public.payment_document_requests r where r.organization_id=p_org and r.payment_id=p.id and r.status='document_sent' and r.created_at>=lo and r.created_at<hi))
 or exists(select 1 from public.message_logs m where m.organization_id=p_org and m.prepared_at>=lo and m.prepared_at<hi and m.status='sent' and m.template_key='bank_info' and not exists(select 1 from public.payment_document_requests r where r.organization_id=p_org and r.student_id=m.student_id and r.status='document_sent' and r.created_at>=m.prepared_at and r.created_at<hi))
 then return false;end if;
 update public.secure_payment_periods set visible_from=hi where organization_id=p_org;
 insert into public.audit_logs(organization_id,action_key,action_label,metadata) values(p_org,'finance_auto_close','Tamamlanan belge dönemi arşivlendi',jsonb_build_object('before',lo,'after',hi));
 return true;
end $$;
revoke all on function public.close_resolved_finance_days(uuid) from public,anon,authenticated;
grant execute on function public.close_resolved_finance_days(uuid) to service_role;
do $$declare org uuid;begin
 select distinct organization_id into strict org from public.isnet_live_issuers;
 perform cron.schedule('sprint-finance-resolved-days','15 1 * * *',format('select public.close_resolved_finance_days(%L::uuid)',org));
end $$;