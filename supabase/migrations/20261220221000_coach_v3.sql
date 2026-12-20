create table public.pool_arrivals (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 staff_id uuid not null references public.staff(id),
 branch_id uuid not null references public.branches(id),
 arrival_day date not null,
 arrived_at timestamptz not null default now(),
 unique(organization_id, staff_id, branch_id, arrival_day)
);
create table public.team_inbox (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id),
 sender_id uuid not null references public.profiles(id),
 recipient_id uuid not null references public.profiles(id),
 body text not null default '' check(char_length(body)<=2000),
 voice text check(length(voice)<=2800000),
 mime text check(mime in ('audio/webm','audio/mp4','audio/ogg')),
 created_at timestamptz not null default now(),
 read_at timestamptz,
 check(sender_id<>recipient_id and (length(trim(body))>0 or (voice is not null and mime is not null)))
);
create index team_inbox_recipient on public.team_inbox(organization_id,recipient_id,created_at desc);
create index team_inbox_sender on public.team_inbox(organization_id,sender_id,created_at desc);
alter table public.pool_arrivals enable row level security;
alter table public.team_inbox enable row level security;
revoke all on public.pool_arrivals,public.team_inbox from public,anon,authenticated;
grant select,insert on public.pool_arrivals,public.team_inbox to service_role;
grant update(read_at) on public.team_inbox to service_role;