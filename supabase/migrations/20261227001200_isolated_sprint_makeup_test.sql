create or replace function public.run_sprint_makeup_test(p_actor uuid,p_land boolean,p_message text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public,pg_temp as $$
declare
 s public.students%rowtype; eid uuid; slot uuid; cid uuid; aid uuid; mid uuid;
 n int; n2 int; flag text; changed int; day date:='2026-12-27';
begin
 if not exists(select from public.profiles where id=p_actor and organization_id='2aa21b5f-ba88-484e-b450-e50bcc7f2f7d' and role in ('admin','owner') and is_active) then raise insufficient_privilege; end if;
 select st.* into strict s from public.students st
 join public.organizations o on o.id=st.organization_id and not o.is_active
 join public.branches b on b.id=st.branch_id and b.organization_id=o.id and not b.is_active and not b.public_registration
 join public.training_groups g on g.id=st.preferred_group_id and g.organization_id=o.id and g.branch_id=b.id and not g.is_active and not g.public_registration
 where st.id='9d18fa33-e478-45cd-961c-60c7af01ced7' and o.id='d64d7c7c-adfd-4b14-81f7-377f887b73c2'
 and st.student_number='SPR-TEST-TELAFI' and st.registration_source='sprintos_test' and not st.is_active and not st.is_deleted and st.phone is null and st.guardian_phone is null and st.email is null and st.guardian_email is null for update of st;
 if exists(select from public.student_enrollments where student_id=s.id) or exists(select from public.guardian_students where student_id=s.id) or exists(select from public.profiles where organization_id=s.organization_id) then raise exception 'Test ortamı uygun değil';end if;
 begin
 insert into public.student_enrollments(organization_id,student_id,branch_id,group_id,start_date,planned_end_date,normal_end_date,lesson_weekdays,total_lessons,used_lessons,status) values(s.organization_id,s.id,s.branch_id,s.preferred_group_id,day-1,day+48,day+48,array[6]::smallint[],8,0,'active') returning id into eid;
 insert into public.lesson_schedules(organization_id,branch_id,group_id,weekday,start_time,end_time,is_active,makeup_date) values(s.organization_id,s.branch_id,s.preferred_group_id,0,'19:00','20:00',false,day) returning id into slot;
 select used_lessons into n from public.student_enrollments where id=eid;
 insert into public.student_compensation_lessons(organization_id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status,note) values(s.organization_id,s.id,eid,s.preferred_group_id,slot,day,'planned',case when p_land then 'Kara antrenmanı · 2026-12-27 · '||slot||' · 18:00' else '' end) returning id into cid;
 insert into public.message_logs(organization_id,student_id,template_key,channel,recipient,message_body,status,metadata) values(s.organization_id,s.id,'compensation_plan_change','whatsapp',null,p_message,'prepared',jsonb_build_object('compensation_id',cid,'test',true)) returning id into mid;
 update public.message_logs set status='sent',sent_at=now() where id=mid and status='prepared';
 get diagnostics changed=row_count;
 if changed<>1 then raise exception 'Taslak'; end if;
 update public.message_logs set status='sent' where id=mid and status='prepared';
 if found then raise exception 'Tekrar'; end if;
 insert into public.attendance_records(organization_id,branch_id,student_id,enrollment_id,group_id,schedule_id,lesson_date,status) values(s.organization_id,s.branch_id,s.id,eid,s.preferred_group_id,slot,day,'compensation') returning id into aid;
 select used_lessons into n2 from public.student_enrollments where id=eid;
 if not exists(select from public.student_compensation_lessons where id=cid and status='completed' and completed_at is not null) or n is null or n2 is distinct from n then raise exception 'Yoklama';end if;
 delete from public.attendance_records where id=aid and student_id=s.id;
 select status into flag from public.student_compensation_lessons where id=cid;
 if flag is distinct from 'planned' then raise exception 'Geri alma';end if;
 raise exception using errcode='ZT001',message='rollback';
 exception when sqlstate 'ZT001' then null;
 end;
 if exists(select from public.student_enrollments where id=eid) or exists(select from public.message_logs where id=mid) or exists(select from public.student_compensation_lessons where id=cid) or exists(select from public.lesson_schedules where id=slot) or exists(select from public.attendance_records where id=aid) then raise exception 'Temizlik';end if;
 return jsonb_build_object('ok',true,'before',n,'after',n2,'undo',flag);
end $$;
revoke all on function public.run_sprint_makeup_test(uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.run_sprint_makeup_test(uuid,boolean,text) to service_role;