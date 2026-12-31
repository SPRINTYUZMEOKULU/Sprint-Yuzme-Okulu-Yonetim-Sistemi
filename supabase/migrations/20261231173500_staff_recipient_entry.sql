alter table public.payment_document_requests add column recipient_entry_source text
 check (recipient_entry_source in ('WhatsApp','E-posta','İmzalı belge'));
create function public.staff_receipt_recipient(p_org uuid,p_actor uuid,p_request uuid,p_version timestamptz,p_payment uuid,p_amount numeric,p_fields jsonb,p_consent timestamptz,p_source text,p_confirm boolean)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare r payment_document_requests%rowtype; p student_payments%rowtype;
 n text:=trim(p_fields->>'name'); k text:=p_fields->>'kind'; tax text:=trim(p_fields->>'tax');
 office text:=nullif(trim(p_fields->>'office'),''); addr text:=trim(p_fields->>'address');
 cityname text:=trim(p_fields->>'city'); town text:=trim(p_fields->>'town');
begin
 if not exists(select 1 from profiles where id=p_actor and organization_id=p_org and is_active and role in ('owner','admin')) then return 'forbidden'; end if;
 select * into r from payment_document_requests where id=p_request and organization_id=p_org for update;
 if not found or r.updated_at is distinct from p_version or p_version is null or r.payment_id is distinct from p_payment
 or r.status is distinct from 'payment_received' or r.document_status is distinct from 'not_created'
 or r.document_type is null or r.document_type not in ('pending_classification','e_smm')
 or r.enrollment_id is null or r.customer_completed_at is not null or r.customer_consent_at is not null
 or r.document_number is not null or r.provider_document_id is not null or r.document_pdf_url is not null or r.document_xml_url is not null then return 'changed'; end if;
 select * into p from student_payments where id=p_payment and organization_id=p_org for update;
 if not found or p.student_id is distinct from r.student_id or p.enrollment_id is distinct from r.enrollment_id
 or p.payment_method is null or p.payment_method not in ('bank_transfer','eft') or p.payment_status is distinct from 'received'
 or p.cancelled_at is not null or p.currency is distinct from 'TRY' or p.amount is null or p.amount<=0
 or p.amount is distinct from r.expected_amount or p.amount is distinct from p_amount then return 'payment'; end if;
 if exists(select 1 from secure_payment_periods where organization_id=p_org and (r.created_at<started_at or p.received_at<started_at))
 or exists(select 1 from manual_esmm_reconciliation where payment_id=p.id or request_id=r.id)
 or exists(select 1 from esmm_issue_approvals where payment_id=p.id or request_id=r.id)
 or exists(select 1 from payment_document_requests where payment_id=p.id and id<>r.id and status<>'cancelled') then return 'blocked'; end if;
 if not coalesce(length(n) between 2 and 200 and length(addr) between 6 and 500 and length(cityname) between 2 and 100
 and length(town) between 2 and 100 and length(coalesce(office,''))<=120 and addr not in ('Yeşilbahçe Mahallesi','Yeşilbahçe Mah.')
 and tax !~ '^([0-9])\1+$' and ((k='individual' and tax ~ '^[1-9][0-9]{10}$') or (k='company' and tax ~ '^[0-9]{10}$' and office is not null)),false) then return 'fields'; end if;
 if p_confirm is not true or p_consent is null or p_consent>now() or p_consent<date_trunc('minute',r.created_at)
 or p_source is null or p_source not in ('WhatsApp','E-posta','İmzalı belge') then return 'consent'; end if;
 update payment_document_requests set recipient_type=k,recipient_name=n,tax_identity_number=tax,tax_office=office,address=addr,
 city=cityname,district=town,recipient_entry_source=p_source,customer_consent_at=p_consent,customer_completed_at=now(),updated_at=now()
 where id=r.id and organization_id=p_org;
 insert into audit_logs(organization_id,actor_profile_id,module_key,action_key,action_label,entity_type,entity_id)
 values(p_org,p_actor,'finance','staff_receipt_recipient','Alıcı bilgileri yönetici tarafından kaydedildi · '||p_source,'payment_document_requests',r.id::text);
 return 'saved';
end $$;
revoke all on function public.staff_receipt_recipient(uuid,uuid,uuid,timestamptz,uuid,numeric,jsonb,timestamptz,text,boolean) from public,anon,authenticated;
grant execute on function public.staff_receipt_recipient(uuid,uuid,uuid,timestamptz,uuid,numeric,jsonb,timestamptz,text,boolean) to service_role;
