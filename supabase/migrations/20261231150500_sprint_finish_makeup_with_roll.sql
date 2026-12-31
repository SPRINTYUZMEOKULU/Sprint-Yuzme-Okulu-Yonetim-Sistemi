create or replace function public.sprint_finish_makeup_with_roll(p_actor uuid,p_ids uuid[],p_date date,p_note text,p_start time,p_end time,p_marks jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r jsonb; c public.student_compensation_lessons%rowtype; g public.training_groups%rowtype; slot public.lesson_schedules%rowtype;
 entry record; mark text; day_num integer:=extract(dow from p_date)::int;
begin
 if p_start is null or p_end is null or p_start>=p_end or p_date+p_start>(now() at time zone 'Europe/Istanbul') then raise exception 'Gerçekleşen seans saatlerini kontrol edin.';end if;
 r:=public.complete_verified_reserved_makeup_batch(p_actor,p_ids,p_date,p_note);
 if (r->>'duplicates')::int>0 then raise exception 'Bu seçimde daha önce tamamlanmış hak var. Listeyi yenileyin.';end if;
 for entry in select id,student_id,organization_id,new_value from public.student_activity_logs where id=any(p_ids) order by id loop
  mark:=coalesce(p_marks->>entry.id::text,'unknown');
  if mark not in ('present','absent','unknown') then raise exception 'Geçersiz yoklama.';end if;
  select * into strict c from public.student_compensation_lessons where id=(entry.new_value->>'compensation_id')::uuid and organization_id=entry.organization_id and student_id=entry.student_id and status='completed';
  if slot.id is null then
   select * into strict g from public.training_groups where id=c.target_group_id and organization_id=c.organization_id and is_active;
   select * into slot from public.lesson_schedules where organization_id=g.organization_id and group_id=g.id and weekday in (day_num,case when day_num=0 then 7 else day_num end) and is_active and makeup_date is null and start_time=p_start limit 1;
   if slot.id is null then
    insert into public.lesson_schedules(organization_id,branch_id,group_id,coach_id,weekday,start_time,end_time,is_active,makeup_date)
     values(g.organization_id,g.branch_id,g.id,null,day_num,p_start,p_end,false,p_date)
     on conflict (organization_id,group_id,makeup_date,start_time) where makeup_date is not null do nothing;
    select * into strict slot from public.lesson_schedules where organization_id=g.organization_id and group_id=g.id and makeup_date=p_date and start_time=p_start;
   end if;
   if slot.end_time is distinct from p_end or exists(select 1 from public.lesson_session_exceptions x where x.organization_id=g.organization_id and x.lesson_date=p_date and x.exception_type in ('cancelled','not_held','pool_closed','frozen') and case when x.schedule_id is not null then x.schedule_id=slot.id when x.group_id is not null then x.group_id=g.id else x.branch_id=g.branch_id end) then raise exception 'Seans kapalı veya saatler eşleşmiyor.';end if;
  end if;
  if c.target_group_id is distinct from slot.group_id then raise exception 'Grup eşleşmedi.'; end if;
  update public.student_compensation_lessons set target_schedule_id=slot.id where id=c.id;
  update public.student_activity_logs set new_value=new_value||jsonb_build_object('target_schedule_id',slot.id,'attendance',mark) where source_id=c.id and student_id=c.student_id and activity_type='compensation_manually_completed';
  if mark<>'unknown' then
   insert into public.attendance_records(organization_id,branch_id,student_id,enrollment_id,group_id,schedule_id,coach_id,lesson_date,status,recorded_by,updated_by)
    values(c.organization_id,g.branch_id,c.student_id,c.enrollment_id,g.id,slot.id,slot.coach_id,p_date,case when mark='present' then 'compensation' else 'absent' end,p_actor,p_actor);
  end if;
 end loop;
 return r||jsonb_build_object('schedule',slot.id);
end $$;
revoke all on function public.sprint_finish_makeup_with_roll(uuid,uuid[],date,text,time,time,jsonb) from public,anon,authenticated;
grant execute on function public.sprint_finish_makeup_with_roll(uuid,uuid[],date,text,time,time,jsonb) to service_role;
