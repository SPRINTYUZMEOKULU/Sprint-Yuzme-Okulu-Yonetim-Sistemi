create table if not exists public.shared_notification_tasks (
  organization_id uuid not null,
  task_key text not null,
  claimed_by uuid not null,
  completed_at timestamptz,
  primary key (organization_id, task_key)
);

alter table public.shared_notification_tasks enable row level security;
revoke all on public.shared_notification_tasks from anon, authenticated;
grant select, insert, update, delete on public.shared_notification_tasks to service_role;

create or replace function public.complete_shared_notification_task(
  p_organization_id uuid,
  p_task_key text,
  p_actor_id uuid,
  p_notification_ids uuid[]
) returns boolean
language plpgsql
set search_path = ''
as $$
declare completed_at_value timestamptz := now();
begin
  update public.shared_notification_tasks
    set completed_at = completed_at_value
    where organization_id = p_organization_id and task_key = p_task_key
      and claimed_by = p_actor_id and completed_at is null;
  if not found then
    return false;
  end if;
  update public.system_notifications
    set is_read = true, read_at = completed_at_value
    where organization_id = p_organization_id and id = any(p_notification_ids)
      and notification_type in ('payment_due', 'renewal_decision_required');
  return true;
end;
$$;

revoke all on function public.complete_shared_notification_task(uuid, text, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.complete_shared_notification_task(uuid, text, uuid, uuid[]) to service_role;
