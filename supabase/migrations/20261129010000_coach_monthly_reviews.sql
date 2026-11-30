create table public.coach_monthly_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  review_month date not null check (extract(day from review_month) = 1),
  body text not null check (char_length(body) between 1 and 3000),
  submitted_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  unique (organization_id, student_id, author_id, review_month)
);

alter table public.coach_monthly_reviews enable row level security;
revoke all on public.coach_monthly_reviews from anon, authenticated;
grant select, insert, update on public.coach_monthly_reviews to service_role;

create index coach_monthly_reviews_queue_idx
  on public.coach_monthly_reviews (organization_id, review_month, submitted_at);

create function public.approve_coach_monthly_review(p_organization_id uuid, p_review_id uuid, p_approver_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  review public.coach_monthly_reviews;
begin
  select * into review
  from public.coach_monthly_reviews
  where id = p_review_id and organization_id = p_organization_id
  for update;
  if not found then return false; end if;
  if not exists (select 1 from public.students where id = review.student_id
    and organization_id = p_organization_id and is_deleted = false) then return false; end if;
  if review.approved_at is not null then return true; end if;
  insert into public.student_notes (id, organization_id, student_id, author_id, note_type, target, body, is_guardian_visible)
  values (review.id, review.organization_id, review.student_id, review.author_id, 'coach',
    'Aylık gelişim raporu · ' || to_char(review.review_month, 'YYYY-MM'), review.body, true);
  update public.coach_monthly_reviews set approved_at = now(), approved_by = p_approver_id
  where id = review.id;
  return true;
end;
$$;
revoke execute on function public.approve_coach_monthly_review(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_coach_monthly_review(uuid, uuid, uuid) to service_role;

create function public.list_missing_coach_monthly_reviews(p_organization_id uuid, p_review_month date)
returns table (coach_id uuid, student_id uuid, coach_name text, student_name text)
language sql stable
set search_path = public
as $$
  select distinct c.auth_user_id, s.id, concat_ws(' ', c.first_name, c.last_name), concat_ws(' ', s.first_name, s.last_name)
  from public.attendance_records a
  join public.staff c on c.organization_id = a.organization_id
    and (a.coach_id in (c.id, c.auth_user_id) or a.recorded_by = c.auth_user_id)
  join public.profiles p on p.id = c.auth_user_id and p.organization_id = c.organization_id
  join public.students s on s.id = a.student_id and s.organization_id = a.organization_id
  where a.organization_id = p_organization_id and a.status = 'present'
    and a.lesson_date >= p_review_month and a.lesson_date < p_review_month + interval '1 month'
    and c.is_active and c.login_enabled and p.is_active and p.role = 'coach' and not s.is_deleted
    and not exists (select 1 from public.coach_monthly_reviews r where r.organization_id = p_organization_id
      and r.student_id = s.id and r.author_id = c.auth_user_id and r.review_month = p_review_month)
  order by 3, 4;
$$;
revoke execute on function public.list_missing_coach_monthly_reviews(uuid, date) from public, anon, authenticated;
grant execute on function public.list_missing_coach_monthly_reviews(uuid, date) to service_role;
