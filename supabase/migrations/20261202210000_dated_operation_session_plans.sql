begin;

create table public.operation_session_plans (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  schedule_id uuid not null references public.lesson_schedules(id) on delete cascade,
  lesson_date date not null,
  lane_label text check (char_length(lane_label) <= 80),
  note text check (char_length(note) <= 2000),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  primary key (organization_id, schedule_id, lesson_date)
);

alter table public.operation_session_plans enable row level security;

revoke all on public.operation_session_plans from public, anon, authenticated;
grant select, insert, update on public.operation_session_plans to authenticated;

create policy manage_organization_operation_plans
on public.operation_session_plans for all to authenticated
using (
  exists (
    select 1 from public.profiles actor
    where actor.id = (select auth.uid())
      and actor.is_active
      and actor.organization_id = operation_session_plans.organization_id
      and actor.role::text in ('owner', 'admin', 'branch_manager')
  )
)
with check (
  exists (
    select 1 from public.profiles actor
    join public.lesson_schedules schedule on schedule.id = operation_session_plans.schedule_id
      and schedule.organization_id = actor.organization_id
    where actor.id = (select auth.uid())
      and actor.is_active
      and actor.organization_id = operation_session_plans.organization_id
      and actor.role::text in ('owner', 'admin', 'branch_manager')
  )
  and (published_by is null or published_by = (select auth.uid()))
);

create function public.get_published_operation_plan(p_schedule_id uuid, p_lesson_date date)
returns table (lane_label text)
language sql stable security definer set search_path = ''
as $$
  with actor as (
    select p.id, p.organization_id, p.role::text as role,
      array[p.id] || array(
        select s.id from public.staff s
        where s.organization_id = p.organization_id and s.auth_user_id = p.id and s.is_active
      ) as coach_ids
    from public.profiles p
    where p.id = (select auth.uid()) and p.is_active
      and p.role::text in ('owner', 'admin', 'branch_manager', 'registration_staff', 'accounting', 'coach')
  )
  select coalesce(plan.lane_label, preferences.lane_label)
  from actor
  join public.operation_session_plans plan on plan.organization_id = actor.organization_id
  join public.lesson_schedules schedule on schedule.id = plan.schedule_id
    and schedule.organization_id = plan.organization_id
  left join public.lesson_shared_session_preferences preferences on preferences.schedule_id = schedule.id
    and preferences.organization_id = schedule.organization_id
  where plan.schedule_id = p_schedule_id and plan.lesson_date = p_lesson_date
    and plan.published_at is not null
    and (
      actor.role <> 'coach'
      or schedule.coach_id = any(actor.coach_ids)
      or exists (
        select 1 from public.training_groups g where g.id = schedule.group_id
          and g.organization_id = actor.organization_id and g.primary_coach_id = any(actor.coach_ids)
      )
      or exists (
        select 1 from public.lesson_staff_assignments a where a.organization_id = actor.organization_id
          and a.is_active and a.coach_id = any(actor.coach_ids)
          and (a.schedule_id = schedule.id or (a.schedule_id is null and a.group_id = schedule.group_id))
      )
      or exists (
        select 1 from public.lesson_student_assignments a where a.organization_id = actor.organization_id
          and a.is_active and a.coach_id = any(actor.coach_ids)
          and (a.schedule_id = schedule.id or (a.schedule_id is null and a.group_id = schedule.group_id))
      )
    );
$$;

revoke all on function public.get_published_operation_plan(uuid, date) from public, anon;
grant execute on function public.get_published_operation_plan(uuid, date) to authenticated;

commit;
