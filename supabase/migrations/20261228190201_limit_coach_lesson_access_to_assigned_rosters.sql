create function private.sprint_attendance_scope(org uuid, branch uuid, grp uuid, slot uuid, learner uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
 select 1 from public.profiles p
 where p.id=auth.uid() and p.organization_id=org and p.is_active and
 (p.role in ('owner','admin','branch_manager','registration_staff','accounting') or
 (p.role='coach' and exists(
 select 1 from public.staff t where t.auth_user_id=p.id and t.organization_id=org
 and t.is_active and t.login_enabled and t.account_archived_at is null and
 (t.is_super_user or (
 (t.all_branches or exists(select from public.staff_branches b where b.staff_id=t.id and b.organization_id=org and b.branch_id=branch))
 and exists (
 select from public.lesson_schedules l join public.training_groups g on g.id=l.group_id and g.organization_id=org
 where g.is_active and (l.is_active or l.makeup_date is not null) and l.id=slot and l.organization_id=org and l.branch_id=branch and l.group_id=grp and (
 exists(select from public.lesson_student_assignments a where a.organization_id=org and a.is_active and a.schedule_id=slot and a.student_id=learner and a.coach_id in(p.id,t.id))
 or ((l.coach_id in(p.id,t.id) or g.primary_coach_id in(p.id,t.id) or
 exists(select from public.lesson_staff_assignments f where f.organization_id=org and f.is_active and f.coach_id in(p.id,t.id) and (f.schedule_id=slot or (f.schedule_id is null and f.group_id=grp))))
 and (not exists(select from public.lesson_student_assignments a where a.organization_id=org and a.is_active and a.schedule_id=slot and a.student_id=learner and a.coach_id is not null)
 or exists(select from public.lesson_student_assignments a where a.organization_id=org and a.is_active and a.schedule_id=slot and a.student_id=learner and a.coach_id is null)))
 )
 )))))))
$$;
revoke all on function private.sprint_attendance_scope(uuid,uuid,uuid,uuid,uuid) from public,anon;
grant execute on function private.sprint_attendance_scope(uuid,uuid,uuid,uuid,uuid) to authenticated;
create policy sprint_attendance_roster_guard on public.attendance_records as restrictive for all to authenticated
using (private.sprint_attendance_scope(organization_id,branch_id,group_id,schedule_id,student_id))
with check (private.sprint_attendance_scope(organization_id,branch_id,group_id,schedule_id,student_id));
create function private.sprint_coach_roster_ids()
returns setof uuid language sql stable security definer set search_path='' as $$
with me as (
 select p.id as uid,t.id as staff_id,p.organization_id org from public.profiles p
 join public.staff t on t.auth_user_id=p.id and t.organization_id=p.organization_id
 where p.id=auth.uid() and p.is_active and p.role='coach' and t.is_active and t.login_enabled and t.account_archived_at is null
), candidates as (
 select a.student_id learner,a.schedule_id slot from public.lesson_student_assignments a join me on me.org=a.organization_id where a.is_active and a.coach_id in(me.uid,me.staff_id)
 union
 select c.student_id,c.target_schedule_id from public.student_compensation_lessons c join me on me.org=c.organization_id where c.status in ('planned','completed')
 union
 select z.learner,l.id from me join public.lesson_schedules l on l.organization_id=me.org
 join public.training_groups g on g.id=l.group_id and g.organization_id=me.org
 join lateral (
 select x.id learner from public.students x where x.organization_id=me.org and x.preferred_group_id=l.group_id
 union select e.student_id from public.student_enrollments e where e.organization_id=me.org and e.group_id=l.group_id and e.status in ('active','scheduled')
 union select a.student_id from public.attendance_records a where a.organization_id=me.org and a.schedule_id=l.id
 ) z on true
 where l.coach_id in (me.uid,me.staff_id) or g.primary_coach_id in(me.uid,me.staff_id) or exists(select from public.lesson_staff_assignments f where f.organization_id=me.org and f.is_active and f.coach_id in(me.uid,me.staff_id) and (f.schedule_id=l.id or (f.schedule_id is null and f.group_id=l.group_id)))
)
select distinct c.learner from candidates c join public.lesson_schedules l on l.id=c.slot
where private.sprint_attendance_scope(l.organization_id,l.branch_id,l.group_id,l.id,c.learner)
$$;
revoke all on function private.sprint_coach_roster_ids() from public,anon;
grant execute on function private.sprint_coach_roster_ids() to authenticated;
create function private.sprint_limit_coach_roster() returns boolean language sql stable security definer set search_path='' as $$
select exists(select from public.profiles p where p.id=auth.uid() and p.role='coach' and not exists(select from public.staff t where t.auth_user_id=p.id and t.organization_id=p.organization_id and t.is_super_user and t.is_active and t.login_enabled and t.account_archived_at is null))
$$;
revoke all on function private.sprint_limit_coach_roster() from public,anon;
grant execute on function private.sprint_limit_coach_roster() to authenticated;
create policy sprint_assigned_coach_guard on public.students as restrictive for all to authenticated using (not (select private.sprint_limit_coach_roster()) or id in (select private.sprint_coach_roster_ids()));
create policy sprint_assigned_coach_guard on public.student_enrollments as restrictive for all to authenticated using (not (select private.sprint_limit_coach_roster()) or student_id in (select private.sprint_coach_roster_ids()));
create policy sprint_assigned_coach_guard on public.student_compensation_lessons as restrictive for all to authenticated using (not (select private.sprint_limit_coach_roster()) or student_id in (select private.sprint_coach_roster_ids()));
