// A cancelled normal lesson moves to compensation; it does not create a second right.
export function studentLessonRights(p:{total:number;scheduledUsed:number;legacyCompensation:number;enrollment:any;compensations:any[];cancellations:any[];schedules:any[];today:string;time:string}){
 const e=p.enrollment;
 if (e && (e.status === "scheduled" || e.status === "renewal_pending" || (e.start_confirmation_required && !e.actual_started_at))) {
  return {used:0,normal:Math.max(0,p.total),compensation:0,total:Math.max(0,p.total)};
 }
 const rows=periodCancellations(p);
 const elapsed=rows.filter(row=>row.date<p.today||(row.date===p.today&&String(row.schedule.end_time).slice(0,5)<=p.time)).length;
 const upcoming=rows.filter(row=>row.date>p.today||(row.date===p.today&&String(row.schedule.end_time).slice(0,5)>p.time)).length;
 // Unused scheduled rights belong to the student across renewals. Completed
 // history still belongs to its original enrollment and never consumes the new package.
 const currentPeriodCompensations=p.compensations.filter(row=>Boolean(e?.id)&&row.enrollment_id===e.id);
 const planned=currentPeriodCompensations.filter(row=>row.status==='planned').length;
 const reserved=openReservations(rows).length;
 // Student-wide legacy balances must not leak into the next registration period.
 const compensation=Math.max(0,planned+reserved);
 const completed=currentPeriodCompensations.filter(row=>row.status==='completed').length;
 const used=Math.max(0,p.scheduledUsed-elapsed)+completed;
 const normal=Math.max(0,p.total-p.scheduledUsed-upcoming);
 return {used,normal,compensation,total:normal+compensation};
}

export function periodCancellations(p:{enrollment:any;cancellations:any[];schedules:any[]}){
 const e=p.enrollment;
 const operations=new Map<string,any>();
 for(const row of p.cancellations){
  const date=row.old_value?.cancelled_lesson_date;
  const schedule=p.schedules.find(s=>s.id===row.source_id);
  if(row.new_value?.source_compensation_id||row.new_value?.rescheduled_existing_makeup||!date||!e||date<e.start_date||date>e.planned_end_date||schedule?.group_id!==e.group_id)continue;
  operations.set(`${row.source_id}:${date}`,{...row,date,schedule});
 }
 return [...operations.values()];
}

export function openReservations(rows:any[]) {
 return rows.filter(row=>row.new_value?.compensation_mode==='reserve'&&!row.new_value?.compensation_date);
}
