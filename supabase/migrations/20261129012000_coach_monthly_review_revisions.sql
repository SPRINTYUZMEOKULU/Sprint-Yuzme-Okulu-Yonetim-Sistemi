alter table public.coach_monthly_reviews
  add column revision integer not null default 1 check (revision > 0),
  add column return_reason text check (char_length(btrim(return_reason)) between 1 and 600);

create or replace function public.approve_coach_monthly_review(p_organization_id uuid, p_review_id uuid, p_approver_id uuid)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  review public.coach_monthly_reviews;
begin
  select * into review from public.coach_monthly_reviews
    where id = p_review_id and organization_id = p_organization_id for update;
  if not found or review.return_reason is not null then return false; end if;
  if not exists (select 1 from public.students where id = review.student_id
    and organization_id = p_organization_id and is_deleted = false) then return false; end if;
  if review.approved_at is not null then return true; end if;
  insert into public.student_notes (id, organization_id, student_id, author_id, note_type, target, body, is_guardian_visible)
  values (review.id, review.organization_id, review.student_id, review.author_id, 'coach',
    'Aylık gelişim raporu · ' || to_char(review.review_month, 'YYYY-MM'), review.body, true);
  update public.coach_monthly_reviews set approved_at = now(), approved_by = p_approver_id where id = review.id;
  return true;
end;
$$;

create function public.approve_coach_monthly_review(p_organization_id uuid, p_review_id uuid, p_approver_id uuid, p_revision integer)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  perform 1 from public.coach_monthly_reviews
    where id = p_review_id and organization_id = p_organization_id and revision = p_revision for update;
  if not found then return false; end if;
  return public.approve_coach_monthly_review(p_organization_id, p_review_id, p_approver_id);
end;
$$;
revoke execute on function public.approve_coach_monthly_review(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.approve_coach_monthly_review(uuid, uuid, uuid, integer) to service_role;
