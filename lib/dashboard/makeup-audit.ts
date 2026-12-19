import {historyStart} from "@/lib/dashboard/past-attendance";
export const auditTitle="Telafi yoklama kontrolü";
export function auditWindow(today:string){
 const from=historyStart(today);
 const to=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 return {from,to,href:"/raporlar?"+new URLSearchParams({from,to,status:"all",reportType:auditTitle})+"#telafi-kontrol"};
}
export function unmatched(rows:any[],records:any[]){
 const saved=new Set(records.map(r=>r.student_id+"|"+r.lesson_date));
 return rows.filter(r=>r.student_id&&!saved.has(r.student_id+"|"+r.lesson_date));
}
export async function makeupAudit(db:any,org:string,from:string,to:string,branch="all"){
 try{
 if(!org||from>to)return null;
 async function read(table:string,cols:string){
 const rows:any[]=[];
 for(let i=0;;i+=500){
 let q=db.from(table).select(cols).eq("organization_id",org);
 if(table!=="lesson_schedules")q=q.gte("lesson_date",from).lte("lesson_date",to);
 if(table==="student_compensation_lessons")q=q.eq("status","completed");
 const {data,error}=await q.order("id").range(i,i+499);
 if(error||!data)throw Error("audit");
 rows.push(...data);
 if(data.length<500)return rows;
 }
 }
 const [lessons,attendance,schedules]=await Promise.all([
 read("student_compensation_lessons","id,student_id,target_schedule_id,lesson_date,enrollment_id,source_request_id"),
 read("attendance_records","id,student_id,lesson_date"),
 read("lesson_schedules","id,branch_id,start_time")]);
 const byId=new Map<string,any>(schedules.map(s=>[s.id,s]));
 const scoped=lessons.filter(l=>branch==="all"||byId.get(l.target_schedule_id)?.branch_id===branch);
 const rows=unmatched(scoped,attendance).map(l=>{
 const s=byId.get(l.target_schedule_id);
 return {id:String(l.id),student:String(l.student_id),schedule:l.target_schedule_id as string|null,period:l.enrollment_id as string|null,linked:Boolean(l.source_request_id),date:String(l.lesson_date),time:String(s?.start_time||"").slice(0,5),branch:String(s?.branch_id||"")};
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.time.localeCompare(b.time));
 return {rows,people:new Set(rows.map(r=>r.student)).size,total:scoped.length};
 }catch{return null}
}
