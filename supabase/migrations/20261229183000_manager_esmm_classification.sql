-- Choosing a receipt type does not approve or issue a receipt.
create or replace function public.manager_esmm_classification(
 p_org uuid,p_actor uuid,p_request uuid,p_payment uuid,p_version timestamptz,p_amount numeric,p_confirm boolean
) returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare r payment_document_requests%rowtype; p student_payments%rowtype;
begin
 if not exists(select 1 from profiles where id=p_actor and organization_id=p_org and is_active and role in ('owner','admin')) then return 'forbidden'; end if;
 select * into r from payment_document_requests where organization_id=p_org and id=p_request for update;
 if not found or r.updated_at is distinct from p_version or r.document_type is distinct from 'pending_classification'
 or r.status is distinct from 'payment_received' or r.document_status is distinct from 'not_created'
 or r.payment_id is distinct from p_payment or r.enrollment_id is null
 or r.document_number is not null or r.provider_document_id is not null or r.document_pdf_url is not null or r.document_xml_url is not null
 then return 'changed'; end if;
 if r.customer_completed_at is null or r.customer_consent_at is null or
 length(trim(coalesce(r.recipient_name,'')))<2 or length(trim(coalesce(r.address,'')))<5
 or length(trim(coalesce(r.city,'')))<2 or length(trim(coalesce(r.district,'')))<2
 or coalesce(r.tax_identity_number,'') ~ '^([0-9])\1+$'
 or not coalesce((r.recipient_type='individual' and r.tax_identity_number ~ '^[0-9]{11}$')
 or (r.recipient_type='company' and r.tax_identity_number ~ '^[0-9]{10}$' and length(trim(r.tax_office))>0),false)
 then return 'recipient'; end if;
 select * into p from student_payments where id=p_payment and organization_id=p_org for update;
 if not found or p.student_id is distinct from r.student_id or p.enrollment_id is distinct from r.enrollment_id
 or p.payment_method is null or p.payment_method not in ('bank_transfer','eft') or p.payment_status is distinct from 'received'
 or p.cancelled_at is not null or p.currency is distinct from 'TRY' or p.amount is null or p.amount<=0
 or p.amount is distinct from r.expected_amount or p.amount is distinct from p_amount
 then return 'payment'; end if;
 if exists(select 1 from secure_payment_periods where organization_id=p_org and (r.created_at<started_at or p.received_at<started_at)) then return 'period'; end if;
 if exists(select 1 from manual_esmm_reconciliation where payment_id=p.id or request_id=r.id)
 or exists(select 1 from esmm_issue_approvals where payment_id=p.id or request_id=r.id)
 then return 'duplicate'; end if;
 if p_confirm is not true then return 'eligible'; end if;
 update payment_document_requests set document_type='e_smm',updated_at=now() where id=r.id and organization_id=p_org;
 insert into audit_logs(organization_id,actor_profile_id,module_key,action_key,action_label,entity_type,entity_id)
 values(p_org,p_actor,'finance','classify_esmm','Belge türü e-SMM olarak doğrulandı','payment_document_requests',r.id::text);
 return 'classified';
end $$;
revoke all on function public.manager_esmm_classification(uuid,uuid,uuid,uuid,timestamptz,numeric,boolean) from public,anon,authenticated;
grant execute on function public.manager_esmm_classification(uuid,uuid,uuid,uuid,timestamptz,numeric,boolean) to service_role;
