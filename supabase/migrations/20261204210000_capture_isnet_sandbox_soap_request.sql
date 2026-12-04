alter table public.isnet_esmm_sandbox_runs
  add column soap_request_xml text;

comment on column public.isnet_esmm_sandbox_runs.soap_request_xml is
  'SOAP envelope sent to the İşNet sandbox for the synthetic test fixture.';
