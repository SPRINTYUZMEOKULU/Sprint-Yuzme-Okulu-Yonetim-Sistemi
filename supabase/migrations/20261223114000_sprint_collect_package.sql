create or replace function public.sprint_collect_package(payload jsonb, expected_balance numeric)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
 p student_payments%rowtype;
 price numeric; paid numeric; balance numeric; candidates uuid[]; matched uuid;
begin
 p := jsonb_populate_record(null::student_payments,payload);
 if p.amount is null or p.amount<=0 or p.amount<>round(p.amount,2) or p.payment_status is distinct from 'received' or p.currency is distinct from 'TRY' then raise exception 'invalid receipt'; end if;
 select coalesce((select pl.total_amount from student_payment_plans pl where pl.organization_id=e.organization_id and pl.enrollment_id=e.id and pl.status<>'cancelled' order by pl.created_at desc limit 1),cp.price)
 into price from student_enrollments e left join course_packages cp on cp.id=e.package_id
 where e.id=p.enrollment_id and e.organization_id=p.organization_id and e.student_id=p.student_id and e.status in ('active','scheduled') for update of e;
 if not found then raise exception 'inactive enrollment'; end if;
 if p.id is not null and exists(select from student_payments where id=p.id) then raise unique_violation; end if;
 select coalesce(sum(x.amount),0) into paid from student_payments x
 where x.organization_id=p.organization_id and x.enrollment_id=p.enrollment_id and x.student_id=p.student_id
 and x.payment_status in ('received','recorded','paid','completed') and x.cancelled_at is null and not exists(select from student_activity_logs a where a.organization_id=x.organization_id and a.activity_type='financial_obligation_payment' and a.new_value->>'payment_id'=x.id::text);
 balance:=greatest(coalesce(price,0)-paid,0);
 if expected_balance is not null and expected_balance<>balance then raise exception 'balance_changed'; end if;
 if p.amount>balance and length(trim(coalesce(p.description,'')))<5 then raise exception 'excess_reason'; end if;
 insert into student_payments(id,organization_id,student_id,enrollment_id,amount,payment_method,description,received_by,received_at,cash_handover_status,cash_handover_approved_at,payment_installment_id)
 values(coalesce(p.id,gen_random_uuid()),p.organization_id,p.student_id,p.enrollment_id,p.amount,p.payment_method,p.description,p.received_by,p.received_at,p.cash_handover_status,p.cash_handover_approved_at,p.payment_installment_id) returning id into p.id;
 if p.payment_method in ('bank_transfer','eft') then
 select array_agg(d.id) into candidates from payment_document_requests d
 where d.organization_id=p.organization_id and d.student_id=p.student_id and d.enrollment_id=p.enrollment_id and d.payment_id is null
 and d.status in ('waiting_payment','customer_completed','waiting_customer') and d.expires_at>now() and d.expected_amount=p.amount
 and d.created_at>=coalesce((select visible_from from secure_payment_periods where organization_id=p.organization_id),'-infinity'::timestamptz);
 if cardinality(candidates)=1 then
 update payment_document_requests set payment_id=p.id,status='payment_received',payment_method=p.payment_method,updated_at=now()
 where id=candidates[1] and payment_id is null and status in ('waiting_payment','customer_completed')
 and customer_completed_at is not null and customer_consent_at is not null and document_status='not_created'
 and document_number is null and provider_document_id is null and payment_method in ('eft','bank_transfer')
 and expected_amount=p.amount and expires_at>now() and organization_id=p.organization_id and student_id=p.student_id and enrollment_id=p.enrollment_id
 and not exists(select from invoice_bank_allocations where request_id=candidates[1])
 and not exists(select from esmm_issue_approvals where request_id=candidates[1])
 returning id into matched;
 end if;
 end if;
 return jsonb_build_object('id',p.id);
end $$;
revoke all on function public.sprint_collect_package(jsonb,numeric) from public,anon,authenticated;
grant execute on function public.sprint_collect_package(jsonb,numeric) to service_role;
create table public.sprint_collection_errors (
 id bigint generated always as identity primary key,
 organization_id uuid not null references public.organizations(id),
 created_at timestamptz not null default now(),
 reason text not null
);
alter table public.sprint_collection_errors enable row level security;
revoke all on table public.sprint_collection_errors from public,anon,authenticated;
grant select,insert on table public.sprint_collection_errors to service_role;
create index sprint_collection_errors_org_date on public.sprint_collection_errors(organization_id,created_at desc);