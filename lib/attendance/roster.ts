type Enrollment={id:string;freeze_start_date?:string|null;freeze_resume_date?:string|null;freeze_restart_pending?:boolean;start_confirmation_required?:boolean;actual_started_at?:string|null;student_id?:string|null;group_id?:string|null;lesson_weekdays?:number[]|null;status?:string|null;start_date?:string|null;planned_end_date?:string|null;created_at?:string|null;updated_at?:string|null};
type Student={id:string;status?:string|null;first_name?:string|null;last_name?:string|null};
type Membership={student_id?:string|null;group_id?:string|null;is_active?:boolean|null};
type Compensation={enrollment_id?:string|null;student_id:string;target_group_id:string;target_schedule_id?:string|null;lesson_date:string;status:string};
function hasDay(e:Enrollment|undefined,uiDay:number){const ds=Array.isArray(e?.lesson_weekdays)?e!.lesson_weekdays!.map(Number):[];if(!e||!ds.length)return false;return ds.some(d=>(d===7?0:d)===(uiDay===7?0:uiDay))}
function enrollmentStamp(e:Enrollment){return Date.parse(e.created_at||e.updated_at||`${e.start_date||"1970-01-01"}T00:00:00Z`)||0}
function newestEnrollment(rows:Enrollment[]){return [...rows].sort((a,b)=>enrollmentStamp(b)-enrollmentStamp(a)||String(b.start_date||"").localeCompare(String(a.start_date||""))||String(b.id).localeCompare(String(a.id)))[0]}

// Shared by the daily attendance screen and dashboard counters.
export function attendanceRoster<S extends Student,E extends Enrollment>(p:{students:S[];enrollments:E[];memberships:Membership[];compensationLessons:Compensation[]},groupId:string,scheduleId:string,date:string,day:number){
   const frozenStudentIds = new Set(p.enrollments.filter(e =>
     e.freeze_start_date && e.freeze_resume_date && date >= e.freeze_start_date && (e.freeze_restart_pending || date < e.freeze_resume_date)
   ).map(e => e.student_id));
   const enrollmentRows=p.enrollments.filter(e=>e.group_id===groupId&&(e.status==="active"||(e.status==="scheduled"&&!e.start_confirmation_required))&&(!e.start_date||e.start_date<=date)&&(!e.planned_end_date||date<=e.planned_end_date));
   const enrollmentByStudent=new Map<string,E>();
   for(const enrollment of enrollmentRows){const studentId=enrollment.student_id||"";if(!studentId)continue;const current=enrollmentByStudent.get(studentId);enrollmentByStudent.set(studentId,current?newestEnrollment([current,enrollment]) as E:enrollment)}

   const memberIds=new Set(p.memberships.filter(m=>m.is_active!==false&&m.group_id===groupId&&m.student_id&&hasDay(enrollmentByStudent.get(m.student_id),day)&&(!enrollmentByStudent.get(m.student_id)?.start_date||enrollmentByStudent.get(m.student_id)!.start_date!<=date)).map(m=>m.student_id as string));
   // Check the source period, including when its makeup targets a different group.
   // A future/pending renewal must not leak into another session through compensation.
   const sourceEnrollments=new Map(p.enrollments.map(e=>[e.id,e]));
   const compensationIds=new Set(p.compensationLessons.filter(c=>{
     const source=c.enrollment_id?sourceEnrollments.get(c.enrollment_id):undefined;
     return (!source || ((!source.start_date || source.start_date<=date) &&
       (!source.start_confirmation_required || Boolean(source.actual_started_at)))) && ["planned","completed"].includes(c.status)&&c.target_group_id===groupId&&c.lesson_date===date&&(!c.target_schedule_id||c.target_schedule_id===scheduleId);}).map(c=>c.student_id));
   const ids=new Set([...memberIds,...compensationIds].filter(id => !frozenStudentIds.has(id)));
   const students=p.students.filter(s=>{const e=enrollmentByStudent.get(s.id);const priorCompensation=compensationIds.has(s.id)&&p.compensationLessons.some(c=>c.student_id===s.id&&c.enrollment_id&&c.enrollment_id!==e?.id&&["planned","completed"].includes(c.status)&&c.target_group_id===groupId&&c.lesson_date===date&&(!c.target_schedule_id||c.target_schedule_id===scheduleId));return priorCompensation||!e?.start_confirmation_required||Boolean(e.actual_started_at)}).filter(s=>ids.has(s.id)&&String(s.status||"").toLocaleLowerCase("tr-TR")==="active").sort((a,b)=>`${a.first_name||""} ${a.last_name||""}`.trim().localeCompare(`${b.first_name||""} ${b.last_name||""}`.trim(),"tr"));
   return {students,enrollmentByStudent,compensationIds};
}

// Eligibility is evaluated only after roster, freeze, cancellation and coach filters.
// The scheduled counter can consume today's last slot before attendance is entered.
export function canMarkRegular(e: {status?:string|null; normal_end_date?:string|null; total_lessons?:number|null; used_lessons?:number|null} | undefined, date:string) {
  if (!e || e.status !== "active") return false;
  const total = Number(e.total_lessons || 0);
  const used = Number(e.used_lessons || 0);
  return total > 0 && (used < total || (used === total && e.normal_end_date === date));
}
