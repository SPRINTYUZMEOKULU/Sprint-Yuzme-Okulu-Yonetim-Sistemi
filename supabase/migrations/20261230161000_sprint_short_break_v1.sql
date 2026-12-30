create or replace function public.sprint_short_break_v1(b uuid, first_day date, reopen date, why text, expected text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 org uuid; actor uuid:=auth.uid(); branch_name text; slots uuid[]; days date[]; n int;
 r record; f record; ns date; ne date; wd int[]; lost int; d date; finish date; next_day date; rows_out jsonb:='[]'; token text; plan jsonb;
begin
 select p.organization_id,br.name into org,branch_name from public.profiles p join public.branches br on br.organization_id=p.organization_id and br.id=b and br.is_active
 where p.id=actor and p.is_active and (p.role in ('owner','admin') or (p.role='branch_manager' and p.branch_id=b));
 if org is null then raise exception 'Şube yetkisi bulunamadı.'; end if;
 if first_day is null or reopen is null or first_day<(now() at time zone 'Europe/Istanbul')::date or reopen-first_day not between 1 and 31 or coalesce(length(trim(why)),0) not between 1 and 160 then raise exception 'Bugünden itibaren 1–31 gün ve kapanış nedeni seçin.'; end if;
 perform pg_advisory_xact_lock(hashtext(b::text));
 if exists(select from public.facility_season_pauses where branch_id=b and status='closed') then raise exception 'Şubede açık sezon kapanışı var.';end if;
 select array_agg(s.id order by i,s.id),array_agg(first_day+i order by i,s.id) into slots,days from public.lesson_schedules s join public.training_groups g on g.id=s.group_id and g.is_active cross join generate_series(0,reopen-first_day-1) i
 where s.branch_id=b and s.organization_id=org and s.is_active and s.makeup_date is null and s.weekday%7=extract(dow from first_day+i);
 n:=coalesce(cardinality(slots),0);
 if n=0 then raise exception 'Bu aralıkta düzenli seans yok.';end if;
 if exists(select from public.lesson_session_exceptions where branch_id=b and lesson_date>=first_day and lesson_date<reopen)
 or exists(select from public.lesson_consumption_exceptions x join public.training_groups g on g.id=x.group_id where g.branch_id=b and x.lesson_date>=first_day and x.lesson_date<reopen)
 or exists(select from public.attendance_records where branch_id=b and lesson_date>=first_day and lesson_date<reopen)
 or exists(select from public.student_compensation_lessons m join public.training_groups g on g.id=m.target_group_id where g.branch_id=b and m.status='planned' and m.lesson_date>=first_day and m.lesson_date<reopen)
 or exists(select from public.student_activity_logs l where l.organization_id=org and l.source_id=any(slots) and l.activity_type='lesson_cancellation_compensation' and (l.old_value->>'cancelled_lesson_date') between first_day::text and (reopen-1)::text)
 then raise exception 'Mevcut iptal, yoklama veya telafi var. Çakışan günleri kontrol edin.';end if;
 for r in select e.*,concat_ws(' ',s.first_name,s.last_name) as person from public.student_enrollments e join public.students s on s.id=e.student_id and s.organization_id=org and s.is_active and not s.is_deleted
 where e.organization_id=org and e.branch_id=b and e.status in ('active','scheduled') and e.start_date<reopen and e.planned_end_date>=first_day and e.used_lessons<e.total_lessons order by e.id for update of e loop
 select array_agg(distinct v%7) into wd from public.student_attendance_plans a cross join lateral unnest(a.selected_weekdays) v where a.enrollment_id=r.id and a.group_id=r.group_id and a.is_active;
 if wd is null then select array_agg(v%7) into wd from unnest(r.lesson_weekdays) v;end if;
 select count(distinct x.dt) into lost from unnest(slots,days) x(sid,dt) join public.lesson_schedules ls on ls.id=x.sid
 where ls.group_id=r.group_id and x.dt between greatest(r.start_date,r.transfer_effective_date) and r.planned_end_date and extract(dow from x.dt)::int=any(wd)
 and (r.freeze_start_date is null or x.dt<r.freeze_start_date or (not r.freeze_restart_pending and x.dt>=r.freeze_resume_date));
 if lost=0 then continue;end if;
 select min(day), (array_agg(day order by day) filter(where day>r.planned_end_date))[lost] into next_day,finish
 from (select reopen+i as day from generate_series(0,greatest(0,r.planned_end_date-reopen)+120) i
 where extract(dow from reopen+i)::int=any(wd)
 and exists(select from public.lesson_schedules ls where ls.group_id=r.group_id and ls.is_active and ls.makeup_date is null and ls.weekday%7=extract(dow from reopen+i))
 and not exists(select from public.lesson_consumption_exceptions x where x.group_id=r.group_id and x.lesson_date=reopen+i and not x.consume_right)
 and not exists(select from public.lesson_session_exceptions x where x.group_id=r.group_id and x.lesson_date=reopen+i and x.exception_type='not_held')
 and not exists(select from public.student_compensation_lessons m where m.student_id=r.student_id and m.lesson_date=reopen+i and m.status='planned')
 and (r.freeze_start_date is null or reopen+i<r.freeze_start_date or (not r.freeze_restart_pending and reopen+i>=r.freeze_resume_date))) z;
 if finish is null then raise exception 'Yeni bitiş hesaplanamadı.';end if;
for f in select * from public.student_enrollments e where e.student_id=r.student_id and e.id<>r.id and e.status in ('active','scheduled') and e.start_date>r.planned_end_date and e.start_date<=finish for update loop
 if f.status<>'scheduled' or f.group_id is distinct from r.group_id or f.used_lessons<>0 or f.start_date<reopen or f.lesson_weekdays is distinct from r.lesson_weekdays or f.actual_started_at is not null then raise exception 'Sonraki paketle çakışma var.';end if;
 select min(day),(array_agg(day order by day))[f.total_lessons] into ns,ne from (select finish+i as day from generate_series(1,7*f.total_lessons+90) i
 where extract(dow from finish+i)::int=any(wd) and exists(select from public.lesson_schedules ls where ls.group_id=f.group_id and ls.is_active and ls.makeup_date is null and ls.weekday%7=extract(dow from finish+i))
 and not exists(select from public.lesson_consumption_exceptions x where x.group_id=f.group_id and x.lesson_date=finish+i and not x.consume_right)) z;
 if ne is null or ne<f.planned_end_date or exists(select from public.student_enrollments e where e.student_id=f.student_id and e.id not in (r.id,f.id) and e.status in ('active','scheduled') and e.start_date<=ne and e.planned_end_date>=ns) then raise exception 'Yenileme tarihleri çakışıyor.';end if;
 rows_out:=rows_out||jsonb_build_object('name',r.person,'enrollment',f.id,'old',f.planned_end_date,'end',ne,'next',ns,'count',0,'renewal',true,'previous',f.start_date);
 if expected is not null then
 update public.student_enrollments set start_date=ns,planned_end_date=ne,normal_end_date=ne,compensation_end_date=case when compensation_end_date is not null then ne end where id=f.id;
 update public.student_attendance_plans set start_date=ns,normal_planned_end_date=ne,compensation_planned_end_date=ne where enrollment_id=f.id and is_active;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,old_value,new_value) values(org,f.student_id,'facility_short_break','Yenileme tarihi güncellendi',why,jsonb_build_object('start_date',f.start_date,'planned_end_date',f.planned_end_date),jsonb_build_object('start_date',ns,'planned_end_date',ne,'enrollment_id',f.id,'actor',actor));
 end if;
end loop;
rows_out:=rows_out||jsonb_build_object('name',r.person,'enrollment',r.id,'old',r.planned_end_date,'end',finish,'next',next_day,'count',lost);
 if expected is not null then
 update public.student_enrollments set planned_end_date=finish,normal_end_date=case when normal_end_date is null or normal_end_date=r.planned_end_date then finish else normal_end_date end,compensation_end_date=case when compensation_end_date=r.planned_end_date then finish else compensation_end_date end where id=r.id;
 update public.student_attendance_plans set normal_planned_end_date=case when normal_planned_end_date is null or normal_planned_end_date=r.planned_end_date then finish else normal_planned_end_date end,compensation_planned_end_date=case when compensation_planned_end_date is null or compensation_planned_end_date=r.planned_end_date then finish else compensation_planned_end_date end where enrollment_id=r.id and is_active;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,old_value,new_value) values(org,r.student_id,'facility_short_break','Kısa süreli kapanış',why,jsonb_build_object('planned_end_date',r.planned_end_date),jsonb_build_object('planned_end_date',finish,'reopen',reopen,'next',next_day,'protected',lost,'closure_date',first_day,'enrollment_id',r.id,'actor',actor));
 end if;
 end loop;
 token:=md5(jsonb_build_array(b,first_day,reopen,why,slots,days,rows_out)::text);
 if expected is not null then
 if expected<>token then raise exception 'Plan değişti. Yeniden önizleyin.';end if;
 insert into public.lesson_session_exceptions(organization_id,branch_id,group_id,schedule_id,lesson_date,exception_type,reason,created_by)
 select org,b,s.group_id,s.id,x.dt,'not_held',why,actor from unnest(slots,days) x(sid,dt) join public.lesson_schedules s on s.id=x.sid;
 insert into public.lesson_consumption_exceptions(organization_id,group_id,schedule_id,lesson_date,consume_right,reason,created_by)
 select org,s.group_id,s.id,x.dt,false,why,actor from unnest(slots,days) x(sid,dt) join public.lesson_schedules s on s.id=x.sid;
 end if;
 return jsonb_build_object('token',token,'sessions',n,'items',rows_out,'applied',expected is not null);
end $$;
revoke all on function public.sprint_short_break_v1(uuid,date,date,text,text) from public,anon;
grant execute on function public.sprint_short_break_v1(uuid,date,date,text,text) to authenticated;