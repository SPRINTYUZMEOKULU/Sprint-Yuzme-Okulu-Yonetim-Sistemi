do $migration$ declare src text:=pg_get_functiondef('public.decide_individual_compensation(uuid,uuid,text,text)'::regprocedure); begin
 if strpos(src,$new$  select format(E'*SPRİNT YÜZME OKULU | BİREYSEL TELAFİ DERSİ*\n\nDeğerli %s,\n\n*%s* için %s telafi dersi planlandı.\n\n📍 *%s*\n%s\n\n*Güncel dönem bitişi* · %s\nBu program yalnızca belirtilen telafi dersleri için geçerlidir.\n\n*Sprint Yüzme Okulu Yönetimi*',
    case when audience.adult then 'Kursiyerimiz' else 'Velimiz' end,concat_ws(' ',st.first_name,st.last_name),r.lesson_count,
    case when strpos(g.name,b.name)=1 then g.name else concat_ws(' · ',b.name,g.name) end,
    (select string_agg(format('• *%s* · %s–%s',to_char((x->>'date')::date,'DD.MM.YYYY'),to_char(slot.start_time,'HH24:MI'),to_char(slot.end_time,'HH24:MI')),E'\n' order by x->>'date')
       from jsonb_array_elements(dates) x join public.lesson_schedules slot on slot.organization_id=actor.organization_id and slot.id=(x->>'schedule_id')::uuid),
    to_char(greatest(e.planned_end_date,e.compensation_end_date,last_day),'DD.MM.YYYY')),
    regexp_replace(case when audience.adult then coalesce(nullif(btrim(st.phone),''),st.guardian_phone,'') else coalesce(nullif(btrim(st.guardian_phone),''),st.phone,'') end,'[^0-9]','','g')
  into message_body,recipient
  from public.students st join public.training_groups g on g.id=e.group_id and g.organization_id=st.organization_id
  join public.branches b on b.id=g.branch_id and b.organization_id=st.organization_id
  cross join lateral (select lower(g.course_type) similar to '%(yetişkin|yetiskin|adult|master)%' adult) audience
  where st.id=r.student_id and st.organization_id=actor.organization_id;$new$)>0 then return; end if;
 if length(src)-length(replace(src,$old$  message_body:=r.lesson_count||' adet telafi dersiniz yönetici onayıyla planlanmıştır.'||E'\n'||(select string_agg(to_char((x->>'date')::date,'DD.MM.YYYY'),' · ') from jsonb_array_elements(dates) x)||E'\n\nSprint Yüzme Okulu';
  select regexp_replace(coalesce(nullif(btrim(guardian_phone),''),phone,''),'[^0-9]','','g') into recipient from public.students where id=r.student_id and organization_id=actor.organization_id;$old$,''))<>length($old$  message_body:=r.lesson_count||' adet telafi dersiniz yönetici onayıyla planlanmıştır.'||E'\n'||(select string_agg(to_char((x->>'date')::date,'DD.MM.YYYY'),' · ') from jsonb_array_elements(dates) x)||E'\n\nSprint Yüzme Okulu';
  select regexp_replace(coalesce(nullif(btrim(guardian_phone),''),phone,''),'[^0-9]','','g') into recipient from public.students where id=r.student_id and organization_id=actor.organization_id;$old$) then raise exception 'Unexpected notice source'; end if;
 execute replace(src,$old$  message_body:=r.lesson_count||' adet telafi dersiniz yönetici onayıyla planlanmıştır.'||E'\n'||(select string_agg(to_char((x->>'date')::date,'DD.MM.YYYY'),' · ') from jsonb_array_elements(dates) x)||E'\n\nSprint Yüzme Okulu';
  select regexp_replace(coalesce(nullif(btrim(guardian_phone),''),phone,''),'[^0-9]','','g') into recipient from public.students where id=r.student_id and organization_id=actor.organization_id;$old$,$new$  select format(E'*SPRİNT YÜZME OKULU | BİREYSEL TELAFİ DERSİ*\n\nDeğerli %s,\n\n*%s* için %s telafi dersi planlandı.\n\n📍 *%s*\n%s\n\n*Güncel dönem bitişi* · %s\nBu program yalnızca belirtilen telafi dersleri için geçerlidir.\n\n*Sprint Yüzme Okulu Yönetimi*',
    case when audience.adult then 'Kursiyerimiz' else 'Velimiz' end,concat_ws(' ',st.first_name,st.last_name),r.lesson_count,
    case when strpos(g.name,b.name)=1 then g.name else concat_ws(' · ',b.name,g.name) end,
    (select string_agg(format('• *%s* · %s–%s',to_char((x->>'date')::date,'DD.MM.YYYY'),to_char(slot.start_time,'HH24:MI'),to_char(slot.end_time,'HH24:MI')),E'\n' order by x->>'date')
       from jsonb_array_elements(dates) x join public.lesson_schedules slot on slot.organization_id=actor.organization_id and slot.id=(x->>'schedule_id')::uuid),
    to_char(greatest(e.planned_end_date,e.compensation_end_date,last_day),'DD.MM.YYYY')),
    regexp_replace(case when audience.adult then coalesce(nullif(btrim(st.phone),''),st.guardian_phone,'') else coalesce(nullif(btrim(st.guardian_phone),''),st.phone,'') end,'[^0-9]','','g')
  into message_body,recipient
  from public.students st join public.training_groups g on g.id=e.group_id and g.organization_id=st.organization_id
  join public.branches b on b.id=g.branch_id and b.organization_id=st.organization_id
  cross join lateral (select lower(g.course_type) similar to '%(yetişkin|yetiskin|adult|master)%' adult) audience
  where st.id=r.student_id and st.organization_id=actor.organization_id;$new$);
end $migration$;
do $migration$ declare src text:=pg_get_functiondef('public.prepare_saved_makeup_messages(uuid,date)'::regprocedure); begin
 if strpos(src,$new$t.start_time,t.end_time,lower(g.course_type) similar to '%(yetişkin|yetiskin|adult|master)%' adult,g.name group_name$new$)>0 then return; end if;
 if length(src)-length(replace(src,$old$t.start_time,t.end_time,g.name group_name$old$,''))<>length($old$t.start_time,t.end_time,g.name group_name$old$) then raise exception 'Unexpected notice source'; end if;
 execute replace(src,$old$t.start_time,t.end_time,g.name group_name$old$,$new$t.start_time,t.end_time,lower(g.course_type) similar to '%(yetişkin|yetiskin|adult|master)%' adult,g.name group_name$new$);
end $migration$;
do $migration$ declare src text:=pg_get_functiondef('public.prepare_saved_makeup_messages(uuid,date)'::regprocedure); begin
 if strpos(src,$new$Değerli %s,$new$)>0 then return; end if;
 if length(src)-length(replace(src,$old$Değerli Velimiz / Kursiyerimiz,$old$,''))<>length($old$Değerli Velimiz / Kursiyerimiz,$old$) then raise exception 'Unexpected notice source'; end if;
 execute replace(src,$old$Değerli Velimiz / Kursiyerimiz,$old$,$new$Değerli %s,$new$);
end $migration$;
do $migration$ declare src text:=pg_get_functiondef('public.prepare_saved_makeup_messages(uuid,date)'::regprocedure); begin
 if strpos(src,$new$', case when adult then 'Kursiyerimiz' else 'Velimiz' end,student_name,case when p_date=$new$)>0 then return; end if;
 if length(src)-length(replace(src,$old$', student_name,case when p_date=$old$,''))<>length($old$', student_name,case when p_date=$old$) then raise exception 'Unexpected notice source'; end if;
 execute replace(src,$old$', student_name,case when p_date=$old$,$new$', case when adult then 'Kursiyerimiz' else 'Velimiz' end,student_name,case when p_date=$new$);
end $migration$;