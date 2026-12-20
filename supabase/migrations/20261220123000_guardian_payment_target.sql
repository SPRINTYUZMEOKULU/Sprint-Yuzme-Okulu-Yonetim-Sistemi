set lock_timeout = '3s';
alter table public.payment_document_requests
  add column if not exists guardian_target text;
comment on column public.payment_document_requests.guardian_target is
  'Guardian payment: package or obligation ID. NULL for legacy and staff requests.';
