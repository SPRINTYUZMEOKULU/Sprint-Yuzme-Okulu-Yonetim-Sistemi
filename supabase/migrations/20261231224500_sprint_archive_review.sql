create or replace function public.sprint_archive_review(p_org uuid)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
with latest as (
  select distinct on (s.id) r.id, s.id student_id, s.student_number, s.first_name, s.last_name,
    coalesce(r.requested_at,r.created_at) sent_at, b.name branch, s.updated_at
  from public.student_status_change_requests r
  join public.students s on s.id=r.student_id and s.organization_id=r.organization_id
  left join public.branches b on b.id=s.branch_id and b.organization_id=s.organization_id
  where r.organization_id=p_org and r.status='approved' and r.request_type='deactivate'
    and s.status='passive' and s.is_active=false and s.is_deleted=false
  order by s.id,coalesce(r.requested_at,r.created_at) desc nulls last,r.id desc
), reviewed as (
 select l.*, coalesce(links.names,'[]'::jsonb) guardians,
    (exists(select 1 from public.student_payments where student_id=l.student_id)
    or exists(select 1 from public.student_financial_obligations where student_id=l.student_id)
    or exists(select 1 from public.student_payment_installments where student_id=l.student_id)
    or exists(select 1 from public.student_payment_plans where student_id=l.student_id)
    or exists(select 1 from public.payment_document_requests where student_id=l.student_id)
    or exists(select 1 from public.invoice_bank_entries where matched_student_id=l.student_id)) financial
 from latest l left join lateral (
   select jsonb_agg(jsonb_build_object('id',g.id,'name',g.full_name,
     'shared',exists(select 1 from public.guardian_students other where other.guardian_id=g.id and other.student_id<>l.student_id))
     order by g.id) names
   from public.guardian_students gs join public.guardians g on g.id=gs.guardian_id and g.organization_id=p_org
   where gs.student_id=l.student_id
 ) links on true
)
select coalesce(jsonb_agg(to_jsonb(reviewed) order by sent_at desc nulls last,id desc),'[]'::jsonb) from reviewed
$$;

create or replace function public.sprint_archive_finalize_one(p_org uuid,p_student uuid,p_request uuid,p_preview jsonb)
returns boolean language plpgsql security invoker set search_path = public, pg_temp as $$
declare current_item jsonb;
begin
  perform 1 from public.students where id=p_student and organization_id=p_org and status='passive' and not is_active and not is_deleted for update;
  if not found then return false; end if;
  perform 1 from public.student_status_change_requests where id=p_request and student_id=p_student and organization_id=p_org and request_type='deactivate' and status='approved' for update;
  if not found then return false; end if;
  perform 1 from public.guardian_students where student_id=p_student for update;
  select el into current_item from jsonb_array_elements(public.sprint_archive_review(p_org)) el where el->>'id'=p_request::text and el->>'student_id'=p_student::text;
  if current_item is null or current_item is distinct from p_preview or (current_item->>'financial')::boolean then return false; end if;
  -- Existing foreign keys remove the selected student's links and requests only.
  delete from public.students where id=p_student and organization_id=p_org and status='passive' and not is_active and not is_deleted;
  return found;
end $$;
revoke all on function public.sprint_archive_review(uuid),public.sprint_archive_finalize_one(uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.sprint_archive_review(uuid),public.sprint_archive_finalize_one(uuid,uuid,uuid,jsonb) to service_role;