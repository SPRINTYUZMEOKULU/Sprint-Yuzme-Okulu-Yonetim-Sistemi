create function public.claim_live_esmm(p_org uuid,p_request uuid,p_actor uuid,p_ettn uuid,p_snapshot jsonb)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare
 r payment_document_requests%rowtype;
 p student_payments%rowtype;
 a esmm_issue_approvals%rowtype;
 f text;
begin
 if not exists(select 1 from profiles where id=p_actor and organization_id=p_org and is_active and role in ('owner','admin')) then raise exception 'manager required'; end if;
 select * into strict r from payment_document_requests where id=p_request and organization_id=p_org for update;
 select * into strict p from student_payments where id=r.payment_id and organization_id=p_org for update;
 select * into strict a from esmm_issue_approvals where request_id=r.id and payment_id=p.id and organization_id=p_org for update;
 f:=encode(sha256(convert_to(concat_ws('|',r.id::text,p.id::text,p.amount::text,r.recipient_type,r.recipient_name,r.tax_identity_number,r.address,r.city,r.district,r.document_type,r.customer_completed_at::text),current_setting('server_encoding')::name)),'hex');
 if a.fingerprint<>f or a.issue_state<>'not_sent' or r.status<>'payment_received' or r.document_status is distinct from 'not_created' or r.document_type is distinct from 'e_smm'
 or r.customer_consent_at is null or r.customer_completed_at is null or r.document_number is not null or r.provider_document_id is not null or r.document_pdf_url is not null or r.document_xml_url is not null
 or p.student_id is distinct from r.student_id or (r.enrollment_id is not null and p.enrollment_id is distinct from r.enrollment_id)
 or p.payment_method not in ('bank_transfer','eft') or p.payment_status is distinct from 'received' or p.cancelled_at is not null or p.currency is distinct from 'TRY'
 or p.amount is distinct from a.amount or p.amount is distinct from r.expected_amount
 or exists(select 1 from manual_esmm_reconciliation where payment_id=p.id or request_id=r.id)
 or jsonb_build_object('amount',p.amount,'name',r.recipient_name,'taxCode',r.tax_identity_number,'address',r.address,'city',r.city,'town',r.district,'taxOffice',coalesce(r.tax_office,''),'email',coalesce(r.email,''),'note',p.description) is distinct from p_snapshot
 then raise exception 'payment or approval changed'; end if;
 insert into esmm_provider_ledger(organization_id,approval_id,external_document_code,ettn,state) values(p_org,a.id,'SPRINT-LIVE-'||upper(p_ettn::text),p_ettn,'sending');
 update esmm_issue_approvals set issue_state='sending',provider_ettn=p_ettn where id=a.id;
end $$;

create function public.confirm_live_esmm(p_org uuid,p_request uuid,p_ettn uuid,p_number text)
returns void language plpgsql security invoker set search_path=public,pg_temp as $$
declare a esmm_issue_approvals%rowtype;
begin
 if p_number is null or p_number !~ '^[A-Z0-9]{3}[0-9]{13}$' then raise exception 'invalid document number'; end if;
 perform 1 from payment_document_requests where id=p_request and organization_id=p_org for update;
 select * into strict a from esmm_issue_approvals where organization_id=p_org and request_id=p_request and provider_ettn=p_ettn for update;
 if a.issue_state='issued' and a.provider_document_number=p_number then return; end if;
 update esmm_provider_ledger set document_number=p_number,state='provider_confirmed',last_checked_at=now() where approval_id=a.id and organization_id=p_org and ettn=p_ettn and state in ('sending','uncertain');
 if not found then raise exception 'missing reservation'; end if;
 update esmm_issue_approvals set provider_document_number=p_number,issue_state='issued' where id=a.id;
 update payment_document_requests set document_number=p_number,provider_document_id=p_ettn::text,document_status='created',status='document_created',updated_at=now() where id=p_request and organization_id=p_org and payment_id=a.payment_id and document_number is null and status='payment_received';
 if not found then raise exception 'request changed'; end if;
end $$;
revoke all on function public.claim_live_esmm(uuid,uuid,uuid,uuid,jsonb), public.confirm_live_esmm(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_live_esmm(uuid,uuid,uuid,uuid,jsonb), public.confirm_live_esmm(uuid,uuid,uuid,text) to service_role;