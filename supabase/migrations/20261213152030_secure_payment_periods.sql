create table public.secure_payment_periods (organization_id uuid primary key references public.organizations(id), started_at timestamptz not null, visible_from timestamptz not null);
alter table public.secure_payment_periods enable row level security;
revoke all on public.secure_payment_periods from public,anon,authenticated;
grant select,insert,update on public.secure_payment_periods to service_role;
insert into public.secure_payment_periods values ('2aa21b5f-ba88-484e-b450-e50bcc7f2f7d','2026-12-13T15:20:30Z','2026-12-13T15:20:30Z');
create function public.guard_esmm_period() returns trigger language plpgsql security definer set search_path='' as $$
begin
if exists (select 1 from public.secure_payment_periods period join public.payment_document_requests req on req.id=new.request_id join public.student_payments pay on pay.id=new.payment_id where period.organization_id=new.organization_id and (req.created_at<period.started_at or pay.received_at<period.started_at)) then raise exception 'Geçmiş dönem için e-SMM kesim onayı kapalı'; end if;
return new;
end $$;
create trigger guard_esmm_period before insert on public.esmm_issue_approvals for each row execute function public.guard_esmm_period();
