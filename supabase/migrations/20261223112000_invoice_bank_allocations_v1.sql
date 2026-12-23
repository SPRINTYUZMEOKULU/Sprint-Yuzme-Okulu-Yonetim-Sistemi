create table public.invoice_bank_allocations(
 entry_id uuid not null references public.invoice_bank_entries(id),
 request_id uuid primary key references public.payment_document_requests(id),
 payment_id uuid unique not null references public.student_payments(id),
 organization_id uuid not null references public.organizations(id),
 amount numeric not null check(amount>0), created_at timestamptz not null default now());
alter table public.invoice_bank_allocations enable row level security;
revoke all on public.invoice_bank_allocations from public,anon,authenticated,service_role;
grant select on public.invoice_bank_allocations to service_role;
create index invoice_alloc_entry_idx on public.invoice_bank_allocations(entry_id);
create view public.invoice_bank_matches with(security_invoker=true) as
 select e.id,e.organization_id,e.document_request_id,e.amount,e.currency,e.occurred_at,e.status,e.reviewed_at,false as split from public.invoice_bank_entries e where document_request_id is not null and status='linked'
 union all
 select e.id,e.organization_id,a.request_id,a.amount,e.currency,e.occurred_at,e.status,e.reviewed_at,true from public.invoice_bank_entries e join public.invoice_bank_allocations a on a.entry_id=e.id and a.organization_id=e.organization_id where e.status='linked';
revoke all on public.invoice_bank_matches from public,anon,authenticated;
grant select on public.invoice_bank_matches to service_role;
create function public.guard_allocated_entry() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.invoice_bank_allocations a where a.entry_id=new.id or a.request_id=new.document_request_id) then raise exception 'Paylaştırılmış banka hareketi değiştirilemez';end if;
 return new;
end $$;
revoke all on function public.guard_allocated_entry() from public,anon,authenticated;
create trigger guard_allocated_entry before insert or update of document_request_id,amount,status,organization_id,matched_student_id on public.invoice_bank_entries for each row execute function public.guard_allocated_entry();
create function public.split_received_bank(p_org uuid,p_entry uuid,p_requests uuid[],p_actor uuid) returns integer language plpgsql security definer set search_path='' as $$
declare b public.invoice_bank_entries%rowtype; n int; total numeric;
begin
 if not exists(select 1 from public.profiles where organization_id=p_org and id=p_actor and role in ('owner','admin') and is_active) or coalesce(cardinality(p_requests),0) not between 2 and 20 then raise exception 'Yetki veya seçim geçersiz';end if;
 select * into strict b from public.invoice_bank_entries where organization_id=p_org and id=p_entry and status='review' and document_request_id is null and currency='TRY' for update;
 if exists(select 1 from public.invoice_bank_entries where organization_id=p_org and id<>p_entry and status<>'excluded' and content_key=b.content_key) then raise exception 'Benzer hareket';end if;
 perform 1 from public.payment_document_requests r join public.student_payments p on p.id=r.payment_id where r.organization_id=p_org and r.id=any(p_requests) order by r.id for update of r,p;
 update public.invoice_bank_entries set status='linked',reviewed_at=now(),reviewed_by=p_actor,review_note='Ortak havale · Mevcut tahsilatlara dağıtıldı. Yeni ödeme oluşturulmadı.' where id=p_entry;
 insert into public.invoice_bank_allocations(entry_id,organization_id,request_id,payment_id,amount)
 select p_entry,p_org,r.id,p.id,p.amount from public.payment_document_requests r join public.student_payments p on p.id=r.payment_id and p.organization_id=p_org and p.student_id=r.student_id and p.enrollment_id=r.enrollment_id
 where r.id=any(p_requests) and r.organization_id=p_org and r.status='payment_received' and r.document_status='not_created' and r.document_number is null and r.provider_document_id is null and p.payment_status='received' and p.cancelled_at is null and p.currency='TRY' and p.amount=r.expected_amount and p.payment_method in ('bank_transfer','eft')
 and not exists(select 1 from public.invoice_bank_entries where document_request_id=r.id)
 and not exists(select 1 from public.manual_esmm_reconciliation where payment_id=p.id)
 and not exists(select 1 from public.esmm_issue_approvals where payment_id=p.id);
 select count(*),sum(amount) into n,total from public.invoice_bank_allocations where entry_id=p_entry;
 if n<>cardinality(p_requests) or total<>b.amount then raise exception 'Tahsilat tutarı veya eşleşme geçersiz';end if;
 insert into public.audit_logs(organization_id,action_key,action_label,entity_type,entity_id,metadata) values(p_org,'split_received_bank','Ortak havale eşleştirmesi','invoice_bank_entries',p_entry::text,jsonb_build_object('requests',p_requests,'total',total,'authorized_by',p_actor));
 return n;
end $$;
revoke all on function public.split_received_bank(uuid,uuid,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.split_received_bank(uuid,uuid,uuid[],uuid) to service_role;