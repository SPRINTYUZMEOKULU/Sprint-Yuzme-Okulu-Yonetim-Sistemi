create table public.sprint_media_choices(
 id bigint generated always as identity primary key,
 organization_id uuid not null,
 student_id uuid not null references public.students(id) on delete cascade,
 actor_id uuid not null,
 source text not null check(source in ('guardian','registration')),
 choices jsonb not null check(jsonb_typeof(choices)='object'),
 recorded_at timestamptz not null default clock_timestamp()
);
alter table public.sprint_media_choices enable row level security;
revoke all on public.sprint_media_choices from public,anon,authenticated,service_role;
grant select,insert on public.sprint_media_choices to service_role;
grant usage,select on sequence public.sprint_media_choices_id_seq to service_role;
create index sprint_media_latest on public.sprint_media_choices(organization_id,student_id,id desc);
create view public.sprint_media_current with(security_invoker=true) as
select distinct on (organization_id,student_id) organization_id,student_id,id,source,recorded_at,choices
from public.sprint_media_choices order by organization_id,student_id,id desc;
revoke all on public.sprint_media_current from public,anon,authenticated;
grant select on public.sprint_media_current to service_role;
create function public.sprint_media_registration() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.form_snapshot #>> '{consents,media,version}'='SPRINT-MEDIA-1' then
 insert into public.sprint_media_choices(organization_id,student_id,actor_id,source,choices)
 values(new.organization_id,new.student_id,new.id,'registration',new.form_snapshot #> '{consents,media}');
 end if;
 return new;
end;$$;
revoke execute on function public.sprint_media_registration() from public,anon,authenticated;
create trigger sprint_media_registration after insert on public.registration_consents for each row execute function public.sprint_media_registration();