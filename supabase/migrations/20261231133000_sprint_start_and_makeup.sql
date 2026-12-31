CREATE OR REPLACE FUNCTION private.activate_enrollment_period(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare e public.student_enrollments%rowtype; ap_id uuid; iso_days smallint[];
begin
  select * into e from public.student_enrollments where id=p_id for update;
  if not found or e.status not in ('scheduled','renewal_pending') or e.start_date>(now() at time zone 'Europe/Istanbul')::date then
    raise exception 'Yeni dönemin başlangıç tarihi henüz gelmedi.';
  end if;
  update public.student_enrollments set status='completed',updated_at=now()
    where organization_id=e.organization_id and student_id=e.student_id and status='active' and id<>e.id;
  update public.student_enrollments set status='active',start_confirmation_required=true,
    actual_started_at=null,updated_at=now() where id=e.id;
  select array_agg((case when d=0 then 7 else d end)::smallint order by case when d=0 then 7 else d end)
    into iso_days from unnest(e.lesson_weekdays) d;
  update public.student_attendance_plans set is_active=false,updated_at=now()
    where organization_id=e.organization_id and student_id=e.student_id and is_active=true and enrollment_id is distinct from e.id;
  select id into ap_id from public.student_attendance_plans where enrollment_id=e.id and organization_id=e.organization_id order by created_at desc limit 1;
  if ap_id is null then
    insert into public.student_attendance_plans(organization_id,student_id,enrollment_id,group_id,selected_weekdays,
      weekly_frequency,package_lesson_count,start_date,normal_planned_end_date,compensation_planned_end_date,is_active)
    values(e.organization_id,e.student_id,e.id,e.group_id,iso_days,e.weekly_frequency,e.total_lessons,e.start_date,
      e.planned_end_date,e.planned_end_date,true);
  else
    update public.student_attendance_plans set is_active=true,group_id=e.group_id,selected_weekdays=iso_days,
      weekly_frequency=e.weekly_frequency,package_lesson_count=e.total_lessons,start_date=e.start_date,
      normal_planned_end_date=e.planned_end_date,updated_at=now() where id=ap_id;
  end if;
  update public.student_group_memberships set is_active=false,ended_at=e.start_date-1
    where organization_id=e.organization_id and student_id=e.student_id and is_active=true and group_id is distinct from e.group_id;
  if e.group_id is not null and not exists(select 1 from public.student_group_memberships where student_id=e.student_id and is_active=true and group_id=e.group_id) then
    insert into public.student_group_memberships(organization_id,student_id,group_id,started_at,is_active)
      values(e.organization_id,e.student_id,e.group_id,e.start_date,true);
  end if;
  update public.students set preferred_package_id=e.package_id,preferred_group_id=e.group_id,
    branch_id=coalesce(e.branch_id,branch_id),status='active',is_active=true,updated_at=now()
    where id=e.student_id and organization_id=e.organization_id;
  -- Renewal remains pending until the existing manual START control confirms it.
  insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,source_type,source_id,new_value,performed_at)
    values(e.organization_id,e.student_id,'renewal_period_ready','Yeni kayıt dönemi başlatma bekliyor',
      'Planlanan tarih geldi; START onayı olmadan ders ve borç başlamaz.',
      'student_enrollments',e.id,jsonb_build_object('start_date',e.start_date,'planned_end_date',e.planned_end_date),now());
end $function$;
CREATE OR REPLACE FUNCTION private.finalize_enrollment_renewal(p_new_id uuid, p_previous_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare actor public.profiles%rowtype; e public.student_enrollments%rowtype; previous public.student_enrollments%rowtype; result_status text;
begin
  select * into actor from public.profiles where id=auth.uid() and is_active=true;
  if not found or actor.role::text not in ('owner','admin','branch_manager','registration_staff') then raise exception 'Yenileme yetkiniz bulunmuyor.'; end if;
  select * into e from public.student_enrollments where id=p_new_id and organization_id=actor.organization_id;
  if not found or e.status<>'renewal_pending' then raise exception 'Hazırlanan yeni dönem bulunamadı.'; end if;
  perform 1 from public.students where id=e.student_id and organization_id=actor.organization_id and is_deleted=false for update;
  if not found then raise exception 'Öğrenci bulunamadı.'; end if;
  select * into previous from public.student_enrollments where student_id=e.student_id and organization_id=e.organization_id and status='active' for update;
  if previous.id is distinct from p_previous_id then raise exception 'Mevcut kayıt değişti. Sayfayı yenileyin.'; end if;
  if exists(select 1 from public.student_enrollments where student_id=e.student_id and organization_id=e.organization_id and status='scheduled') then
    raise exception 'Bu kursiyerin hazırlanmış sonraki dönemi zaten var. Önce o kaydı kontrol edin.';
  end if;
  if previous.id is not null and e.start_date<=previous.planned_end_date then
    raise exception 'Yeni dönem, mevcut dönemin normal bitişinden sonra başlamalıdır.';
  end if;
  if e.start_date>(now() at time zone 'Europe/Istanbul')::date then
    update public.student_enrollments set status='scheduled',start_confirmation_required=true,actual_started_at=null,updated_at=now() where id=e.id;
    result_status:='scheduled';
  else
    perform private.activate_enrollment_period(e.id); result_status:='active';
  end if;
  return jsonb_build_object('ok',true,'status',result_status);
end $function$;
CREATE OR REPLACE FUNCTION private.complete_student_renewal(p_new_id uuid, p_previous_id uuid, p_note text, p_approval_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  actor public.profiles%rowtype;
  e public.student_enrollments%rowtype;
  pkg public.course_packages%rowtype;
  approval public.approval_requests%rowtype;
  result jsonb;
begin
  select * into actor from public.profiles where id=auth.uid() and is_active=true;
  if not found or actor.role::text not in ('owner','admin','branch_manager','registration_staff') then
    raise exception 'Yenileme yetkiniz bulunmuyor.';
  end if;
  select * into e from public.student_enrollments where id=p_new_id and organization_id=actor.organization_id;
  if not found or e.status<>'renewal_pending' then raise exception 'Hazırlanan yeni dönem bulunamadı.'; end if;
  -- Serialize every renewal for the same student before taking enrollment/approval locks.
  perform 1 from public.students where id=e.student_id and organization_id=actor.organization_id and is_deleted=false for update;
  if not found then raise exception 'Öğrenci bulunamadı.'; end if;
  select * into pkg from public.course_packages where id=e.package_id and organization_id=actor.organization_id and is_active=true;
  if not found then raise exception 'Aktif paket bulunamadı.'; end if;
  if p_approval_id is not null then
    select * into approval from public.approval_requests where id=p_approval_id and organization_id=actor.organization_id
      and student_id=e.student_id and request_type='registration_custom_lesson_count' for update;
    if not found or approval.status<>'approved' or approval.metadata->>'source' is distinct from 'student_renewal_center'
      or approval.metadata->>'consumed_at' is not null
      or approval.new_values->>'total_lessons' is distinct from e.total_lessons::text
      or approval.new_values->>'package_id' is distinct from e.package_id::text
      or approval.new_values->>'group_id' is distinct from e.group_id::text
      or approval.new_values->>'start_date' is distinct from e.start_date::text
      or approval.new_values->>'payment_due_date' is distinct from e.payment_due_date::text then
      raise exception 'Yenileme onayı geçerli değil veya daha önce kullanılmış.';
    end if;
  elsif e.total_lessons<>pkg.lesson_count and e.total_lessons not in (8,12) then
    raise exception 'Standart dışı ders sayısı yönetici onayı gerektirir.';
  end if;
  result:=private.finalize_enrollment_renewal(p_new_id,p_previous_id);
  if coalesce((result->>'ok')::boolean,false)=false then raise exception 'Dönem geçişi tamamlanamadı.'; end if;
  -- Package fee is materialized on explicit START, not when renewal is prepared.
  insert into public.student_renewal_events(organization_id,student_id,previous_enrollment_id,new_enrollment_id,renewal_status,note,created_by)
    values(e.organization_id,e.student_id,p_previous_id,e.id,'scheduled',nullif(left(trim(p_note),1000),''),actor.id);
  insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,source_type,source_id,new_value,performed_by)
    values(e.organization_id,e.student_id,'registration_renewed','Kayıt yenilendi',
      format('%s derslik yeni dönem %s tarihinde başlayacak. Planlanan bitiş: %s.',e.total_lessons,e.start_date,e.planned_end_date),
      'student_renewal',e.id,jsonb_build_object('enrollment_id',e.id,'package_id',e.package_id,'lesson_count',e.total_lessons,'custom_approval_id',p_approval_id),actor.id);
  if p_approval_id is not null then
    update public.approval_requests set metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('consumed_at',now(),'consumed_enrollment_id',e.id)
      where id=p_approval_id and organization_id=actor.organization_id;
  end if;
  return result;
end $function$;
CREATE OR REPLACE FUNCTION public.manage_enrollment_start(p_enrollment_id uuid, p_expected_start_date date, p_start_date date, p_confirm boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.student_enrollments%rowtype;
  actor public.profiles%rowtype;
  ap public.student_attendance_plans%rowtype;
  today date := (now() at time zone 'Europe/Istanbul')::date;
  new_end date;
  previous_end date;
  compensation_extra integer;
  excluded_dates date[];
  new_weekdays smallint[];
begin
  select * into actor from public.profiles where id = auth.uid() and is_active = true;
  if not found or actor.organization_id is null or actor.role::text not in
    ('owner','admin','branch_manager','registration_staff','accounting') then
    raise exception 'Bu işlem için yetkiniz bulunmuyor.';
  end if;
  select * into e from public.student_enrollments
    where id = p_enrollment_id and organization_id = actor.organization_id for update;
  if not found or e.status not in ('active','scheduled') or not exists (
    select 1 from public.students s where s.id=e.student_id
      and s.organization_id=actor.organization_id and s.status='active' and s.is_deleted=false
  ) then raise exception 'Aktif kayıt bulunamadı.'; end if;
  if e.actual_started_at is not null then
    if p_confirm then
      return jsonb_build_object('ok',true,'message','Kursiyer zaten başlatılmış.');
    end if;
    raise exception 'Bu paket başlatılmış. Tarihi yönetici düzeltmesinden kontrol edin.';
  end if;
  if p_confirm and (e.status <> 'active' or not e.start_confirmation_required) then
    raise exception 'Bu kayıt başlangıç onayı beklemiyor.';
  end if;
  -- Legacy unstarted registrations use the same atomic path as pending starts.
  -- Do not change a period with real usage, or normal attendance already recorded.
  if not e.start_confirmation_required and (
    coalesce(e.used_lessons,0)>0 or exists (
      select 1 from public.attendance_records ar
      where ar.organization_id=e.organization_id and ar.student_id=e.student_id
        and ar.enrollment_id=e.id and ar.lesson_date>=e.start_date
        and ar.status in ('present','absent','excused')
    )
  ) then raise exception 'Bu dönemde ders kullanımı veya yoklama var. Yönetici düzeltmesinden kontrol edin.'; end if;
  if e.start_date is distinct from p_expected_start_date then
    raise exception 'Başlangıç tarihi değişmiş. Sayfayı yenileyip tekrar deneyin.';
  end if;
  if p_start_date is null then raise exception 'Başlangıç tarihi zorunludur.'; end if;
  if p_confirm then
    if p_start_date > today then raise exception 'Başlatma tarihi gelecekte olamaz.'; end if;
  elsif p_start_date < today then
    raise exception 'Yeni başlangıç tarihi bugün veya ileri bir tarih olmalıdır.';
  end if;
  select * into ap from public.student_attendance_plans
    where enrollment_id=e.id and organization_id=actor.organization_id and is_active=true
    order by created_at desc limit 1 for update;
  previous_end := coalesce(ap.normal_planned_end_date,e.planned_end_date);
  new_end := previous_end;
  if p_start_date is distinct from e.start_date then
    if coalesce(e.used_lessons,0) > 0 then
      raise exception 'Ders kullanımı olan kaydın başlangıcı bu işlemle değiştirilemez.';
    end if;
    new_weekdays := e.lesson_weekdays;
    if array_length(new_weekdays,1) is null and array_length(ap.selected_weekdays,1) is not null then
      select array_agg((v % 7)::smallint) into new_weekdays from unnest(ap.selected_weekdays) v;
    end if;
    if array_length(new_weekdays,1) is null then raise exception 'Önce ders günleri tanımlanmalıdır.'; end if;
    select array_agg(distinct x.lesson_date) into excluded_dates
      from public.lesson_consumption_exceptions x
      where x.organization_id=e.organization_id and x.group_id=e.group_id
        and x.consume_right=false and x.lesson_date>=p_start_date
        and x.schedule_id is null;
    new_end := public.calculate_package_end_date(p_start_date,new_weekdays,e.total_lessons,coalesce(excluded_dates,'{}'::date[]));
    if new_end is null then raise exception 'Bitiş tarihi hesaplanamadı.'; end if;
    compensation_extra := greatest(0,coalesce(ap.compensation_planned_end_date-previous_end,e.compensation_end_date-previous_end,0));
    update public.student_attendance_plans set start_date=p_start_date,
      normal_planned_end_date=new_end,compensation_planned_end_date=new_end+compensation_extra,updated_by=actor.id
      where enrollment_id=e.id and organization_id=actor.organization_id and is_active=true;
    update public.student_enrollments set start_date=p_start_date,planned_end_date=new_end,
      normal_end_date=case when normal_end_date is not null then new_end else null end,
      compensation_end_date=case when compensation_end_date is not null then new_end+compensation_extra else null end
      where id=e.id;
  end if;
  if e.status='active' and not e.start_confirmation_required then
    update public.student_enrollments set start_confirmation_required=true,updated_at=now() where id=e.id;
  end if;
  if p_confirm then
    update public.student_enrollments set actual_started_at=case when p_start_date < today then (p_start_date + time '12:00') at time zone 'Europe/Istanbul' else now() end,updated_at=now() where id=e.id;
    -- The enrollment row is locked above: duplicate START cannot create duplicate debt.
    if exists(select 1 from public.student_renewal_events r where r.new_enrollment_id=e.id and r.organization_id=e.organization_id) then
      insert into public.student_financial_obligations(organization_id,student_id,enrollment_id,obligation_type,title,description,amount,paid_amount,due_date,status,reminder_days,created_by)
      select e.organization_id,e.student_id,e.id,'installment','Paket ücreti · '||pkg.name,
        'START onayı ile tahakkuk eden yeni dönem paket bedeli.',pkg.price,least(pkg.price,paid.received),coalesce(e.payment_due_date,p_start_date),
        case when paid.received>=pkg.price then 'paid' when paid.received>0 then 'partially_paid' else 'open' end,3,actor.id
      from public.course_packages pkg
      cross join lateral (
        select greatest(0,coalesce(sum(p.amount),0)) received from public.student_payments p
        where p.organization_id=e.organization_id and p.student_id=e.student_id and p.enrollment_id=e.id
        and p.cancelled_at is null and p.payment_status in ('recorded','received','paid','completed')
        and not exists(select 1 from public.student_activity_logs a where a.organization_id=e.organization_id and a.student_id=e.student_id
          and a.activity_type='financial_obligation_payment' and a.new_value->>'payment_id'=p.id::text)
      ) paid
      where pkg.id=e.package_id and not exists(select 1 from public.student_payment_plans pl where pl.organization_id=e.organization_id
        and pl.student_id=e.student_id and pl.enrollment_id=e.id and pl.status<>'cancelled') and pkg.organization_id=e.organization_id and pkg.price>0
      and not exists(select 1 from public.student_financial_obligations o where o.organization_id=e.organization_id
        and o.enrollment_id=e.id and o.obligation_type='installment' and o.title ilike 'Paket ücreti%' and o.status<>'cancelled');
      update public.student_renewal_events set renewal_status='completed' where new_enrollment_id=e.id and organization_id=e.organization_id and renewal_status='scheduled';
    end if;
  end if;
  insert into public.student_activity_logs(
    organization_id,student_id,activity_type,title,description,old_value,new_value,
    source_type,source_id,performed_by,performed_at
  ) values (
    e.organization_id,e.student_id,
    case when p_confirm then 'enrollment_start_confirmed' else 'enrollment_start_rescheduled' end,
    case when p_confirm then 'Kursiyer başlatıldı' else 'Başlangıç tarihi değiştirildi' end,
    case when p_confirm then 'Başlangıç yönetici onayıyla yapıldı.' else 'Kursiyer başlatılmadan yeni tarih planlandı.' end,
    jsonb_build_object('start_date',e.start_date,'planned_end_date',e.planned_end_date),
    jsonb_build_object('start_date',p_start_date,'planned_end_date',new_end,'confirmed',p_confirm),
    'student_enrollments',e.id,actor.id,now()
  );
  return jsonb_build_object('ok',true,'message',
    case when p_confirm then 'Kursiyer başlatıldı ve Aktif listesine alındı.' else 'Başlangıç tarihi güncellendi. Başlat onayı bekleniyor.' end);
end $function$;
CREATE OR REPLACE FUNCTION public.scheduled_used_lessons(p_enrollment_id uuid, p_as_of timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  e public.student_enrollments%rowtype;
  effective_weekdays smallint[];
  local_day date := (p_as_of at time zone 'Europe/Istanbul')::date;
  used_count integer := 0;
  carried integer := 0;
  count_from date;

begin
  select * into e from public.student_enrollments where id=p_enrollment_id;
  if not found or e.total_lessons <= 0 then return 0; end if;
  if e.status in ('scheduled','renewal_pending') or (e.status='active' and e.start_confirmation_required and e.actual_started_at is null) then
    return 0;
  end if;

  count_from := e.start_date;
  if e.transfer_group_id=e.group_id and e.transfer_effective_date is not null
     and e.transfer_used_lessons is not null then
    carried := least(e.total_lessons,greatest(0,e.transfer_used_lessons));
    count_from := greatest(e.start_date,e.transfer_effective_date);
    if carried=e.total_lessons or local_day<count_from then return carried; end if;
  end if;

  select array_agg(v::smallint order by v)
  into effective_weekdays
  from (
    select distinct (case when day=7 then 0 else day end)::smallint as v
    from public.student_attendance_plans ap
    cross join lateral unnest(ap.selected_weekdays) day
    where ap.organization_id=e.organization_id and ap.student_id=e.student_id
      and ap.enrollment_id=e.id and ap.group_id=e.group_id and ap.is_active=true
      and array_length(ap.selected_weekdays,1) is not null
    order by 1
    limit 7
  ) q;

  if array_length(effective_weekdays,1) is null then
    select array_agg(distinct (case when day=7 then 0 else day end)::smallint)
    into effective_weekdays from unnest(e.lesson_weekdays) day;
  end if;
  if array_length(effective_weekdays,1) is null then return carried; end if;

  if e.start_date is null or e.total_lessons is null then return 0; end if;
  -- Read schedules, pauses and exceptions once per enrollment, under caller RLS.
  with slots as materialized (
    select ls.id, (case when ls.weekday=7 then 0 else ls.weekday end) as dow, ls.end_time
    from public.lesson_schedules ls
    where ls.organization_id=e.organization_id and ls.group_id=e.group_id and ls.is_active=true
  ), pauses as materialized (
    select p.closure_date,s.resumed_at
    from public.facility_pause_student_snapshots s
    join public.facility_season_pauses p on p.id=s.pause_id
    where s.enrollment_id=e.id and p.organization_id=e.organization_id
  ), skips as materialized (
    select x.lesson_date from public.lesson_consumption_exceptions x
    where x.organization_id=e.organization_id and x.group_id=e.group_id and x.consume_right=false
      and (x.schedule_id is null or exists(
        select 1 from public.lesson_schedules lsx where lsx.id=x.schedule_id
        and (case when lsx.weekday=7 then 0 else lsx.weekday end)=extract(dow from x.lesson_date)::smallint))
  )
  select count(*) into used_count from (
    select d from generate_series(0, least(local_day,coalesce(e.planned_end_date,local_day))-count_from) g(i)
    cross join lateral (select count_from + g.i as d) days
    where (e.freeze_start_date is null or d < e.freeze_start_date or (not e.freeze_restart_pending and d >= e.freeze_resume_date))
      and extract(dow from d)::smallint=any(effective_weekdays)
      and exists(select 1 from slots ls where ls.dow=extract(dow from d)::smallint
        and (d<local_day or (d=local_day and ls.end_time<=(p_as_of at time zone 'Europe/Istanbul')::time)
          or exists(select 1 from public.attendance_records ar
            where ar.organization_id=e.organization_id and ar.student_id=e.student_id
              and ar.group_id=e.group_id and ar.lesson_date=d and ar.schedule_id=ls.id
              and ar.status in ('present','absent','excused')
              and (ar.enrollment_id=e.id or ar.enrollment_id is null))))
      and not exists(select 1 from pauses p where d>=p.closure_date and (p.resumed_at is null or d<p.resumed_at))
      and not exists(select 1 from skips x where x.lesson_date=d)
    limit (e.total_lessons-carried)
  ) eligible;
  return least(carried+used_count,e.total_lessons);
end $function$;
CREATE OR REPLACE FUNCTION public.student_registration_payment_due(p_student_id uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
 select case when exists (
   select 1 from public.student_enrollments e where e.id=(s.registration_payment_hold->>'enrollment_id')::uuid
     and e.organization_id=s.organization_id and e.student_id=s.id
     and (e.status in ('scheduled','renewal_pending') or (e.start_confirmation_required and e.actual_started_at is null))
 ) then coalesce((
   select sum(greatest(o.amount-coalesce(o.paid_amount,0),0))
   from public.student_financial_obligations o
   where o.organization_id=s.organization_id and o.student_id=s.id and o.status not in ('paid','cancelled')
     and not (o.obligation_type='installment' and coalesce(o.title,'') ilike 'Paket ücreti%'
       and o.enrollment_id is not distinct from (s.registration_payment_hold->>'enrollment_id')::uuid)
 ),0) else public.registration_hold_remaining(s.registration_payment_hold,s.organization_id) end
 from public.students s where s.id=p_student_id;
$function$;

create or replace function public.complete_verified_reserved_makeup(p_actor uuid,p_reservation uuid,p_date date,p_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 actor public.profiles%rowtype; source public.student_activity_logs%rowtype;
 e public.student_enrollments%rowtype; makeup public.student_compensation_lessons%rowtype;
 candidates integer; source_date date; source_group uuid;
 original jsonb;
begin
 select * into actor from public.profiles where id=p_actor and is_active;
 if actor.id is null or actor.organization_id is null or actor.role::text not in ('owner','admin','branch_manager') then
  raise exception 'Telafi tamamlama yetkisi gerekiyor.' using errcode='42501';
 end if;
 if p_date is null or p_date>(now() at time zone 'Europe/Istanbul')::date or length(trim(coalesce(p_note,'')))<3 then
  raise exception 'Gerçekleşen telafi tarihi ve açıklaması zorunludur.';
 end if;
 select * into source from public.student_activity_logs where id=p_reservation and organization_id=actor.organization_id
  and activity_type='lesson_cancellation_compensation' and new_value->>'compensation_mode'='reserve' for update;
 if not found then raise exception 'Kaynak telafi hakkı bulunamadı.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(concat(actor.organization_id,source.student_id,'compensation_plan'),0));
 source_date:=(source.old_value->>'cancelled_lesson_date')::date;
 source_group:=(source.new_value->>'group_id')::uuid;
 if source_date is null or source_group is null or p_date<=source_date then raise exception 'Telafi, iptal edilen eğitimden sonra gerçekleşmiş olmalıdır.'; end if;
 if not exists(select 1 from public.students s where s.id=source.student_id and s.organization_id=actor.organization_id and not s.is_deleted and s.is_active and s.status='active') then
  raise exception 'Kursiyer bulunamadı.';
 end if;
 -- A retry for exactly the same source and date is harmless; never consume another right.
 if nullif(source.new_value->>'compensation_date','') is not null then
  select * into makeup from public.student_compensation_lessons c where c.id=(source.new_value->>'compensation_id')::uuid and c.organization_id=actor.organization_id and c.student_id=source.student_id;
  if makeup.status='completed' and makeup.lesson_date=p_date then return jsonb_build_object('ok',true,'duplicate',true,'id',makeup.id); end if;
  raise exception 'Bu hak daha önce planlanmış veya tamamlanmış; mevcut kaydı kontrol edin.';
 end if;
 select count(*) into candidates from public.student_enrollments n
 where n.organization_id=actor.organization_id and n.student_id=source.student_id and n.group_id=source_group
  and source_date between n.start_date and n.planned_end_date and n.status in ('active','completed')
  and (not coalesce(n.start_confirmation_required,false) or n.actual_started_at is not null);
 if candidates<>1 then raise exception 'Kaynak dönem tekil olarak doğrulanamadı.'; end if;
 select * into e from public.student_enrollments n where n.organization_id=actor.organization_id and n.student_id=source.student_id and n.group_id=source_group
  and source_date between n.start_date and n.planned_end_date and n.status in ('active','completed')
  and (not coalesce(n.start_confirmation_required,false) or n.actual_started_at is not null) for update;
 if exists(select 1 from public.student_compensation_lessons c where c.organization_id=actor.organization_id and c.student_id=source.student_id
   and c.lesson_date=p_date and c.status in ('planned','completed')) then
  raise exception 'Bu tarihte başka telafi mevcut; çift hak düşümü engellendi.';
 end if;
 if exists(select 1 from public.attendance_records a where a.organization_id=actor.organization_id and a.student_id=source.student_id
   and a.lesson_date=p_date and a.status in ('present','absent','excused','compensation')) then
  raise exception 'Bu tarihte yoklama var; mevcut seansla eşleştirme gerekir.';
 end if;
 if exists(select 1 from public.sprint_regular_lesson_students(actor.organization_id,p_date,array[source.student_id])) then
  raise exception 'Aynı günde normal ders var. Telafi tarihi kontrol edilmelidir.';
 end if;
 -- Explicit administrative confirmation, not fabricated attendance.
 insert into public.student_compensation_lessons(organization_id,student_id,enrollment_id,target_group_id,target_schedule_id,lesson_date,status,note,created_by,completed_by,completed_at)
 values(actor.organization_id,source.student_id,e.id,source_group,null,p_date,'completed',left(trim(p_note),1000),actor.id,actor.id,now()) returning * into makeup;
 original:=source.new_value;
 update public.student_activity_logs set new_value=original||jsonb_build_object('compensation_date',p_date,'compensation_id',makeup.id,'completion_method','manual_verified','completed_by',actor.id,'completed_at',now())
  where id=source.id and organization_id=actor.organization_id;
 if not found then raise exception 'Kaynak hak güncellenemedi.'; end if;
 insert into public.student_activity_logs(organization_id,student_id,activity_type,title,description,old_value,new_value,source_type,source_id,performed_by)
 values(actor.organization_id,source.student_id,'compensation_manually_completed','Telafi tamamlandı',left(trim(p_note),1000),jsonb_build_object('reservation_id',source.id,'original_reservation',original),to_jsonb(makeup),'student_compensation_lessons',makeup.id,actor.id);
 -- Do not modify the normal package, payment, or attendance. Never send a message automatically.
 update public.message_logs set status='cancelled' where organization_id=actor.organization_id and student_id=source.student_id
  and template_key='lesson_cancellation_compensation' and status='prepared'
  and metadata->>'source_schedule_id'=source.source_id::text and metadata->>'cancelled_date'=source_date::text;
 return jsonb_build_object('ok',true,'duplicate',false,'id',makeup.id);
end $$;
revoke all on function public.complete_verified_reserved_makeup(uuid,uuid,date,text) from public,anon,authenticated;
grant execute on function public.complete_verified_reserved_makeup(uuid,uuid,date,text) to service_role;

-- All-or-nothing group close, only for the exact reserved rights selected by an administrator.
-- No attendance status is invented for pupils without attendance records.
create or replace function public.complete_verified_reserved_makeup_batch(p_actor uuid,p_reservations uuid[],p_date date,p_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare id uuid; result jsonb; completed integer:=0; duplicates integer:=0;
begin
 if coalesce(cardinality(p_reservations),0) not between 1 and 100 then raise exception '1–100 telafi kaydı seçiniz.'; end if;
 if (select count(distinct (l.new_value->>'group_id',l.old_value->>'cancelled_lesson_date')) from public.student_activity_logs l where l.id=any(p_reservations))<>1 then
  raise exception 'Tek grup ve tek iptal tarihi seçiniz.';
 end if;
 for id in select distinct unnest(p_reservations) order by 1 loop
  result:=public.complete_verified_reserved_makeup(p_actor,id,p_date,p_note);
  if (result->>'duplicate')::boolean then duplicates:=duplicates+1; else completed:=completed+1; end if;
 end loop;
 return jsonb_build_object('ok',true,'completed',completed,'duplicates',duplicates);
end $$;
revoke all on function public.complete_verified_reserved_makeup_batch(uuid,uuid[],date,text) from public,anon,authenticated;
grant execute on function public.complete_verified_reserved_makeup_batch(uuid,uuid[],date,text) to service_role;
