import {historyStart} from "@/lib/dashboard/past-attendance";
export const auditTitle="Telafi yoklama kontrolü";
export function auditWindow(today:string){
 const from=historyStart(today);
 const to=new Date(Date.parse(today+"T12:00:00Z")-86400000).toISOString().slice(0,10);
 return {from,to,href:"/raporlar?"+new URLSearchParams({from,to,status:"all",reportType:auditTitle})+"#telafi-kontrol"};
}
export function unmatched(rows:any[],records:any[]){
 const key=(r:any,s:string)=>[r.student_id,r.lesson_date,r.group_id||r.target_group_id,s].join("|");
 const saved=new Set(records.filter(a=>["present","absent","excused","compensation"].includes(a.status)).map(a=>key(a,a.schedule_id)));
 return rows.filter(r=>r.student_id&&(!r.target_schedule_id||!saved.has(key(r,r.target_schedule_id))));
}
export async function makeupAudit(db:any,org:string,from:string,to:string,branch="all"){
 try{
 if(!org||from>to)return null;
 async function read(table:string,cols:string){
 const rows:any[]=[];
 for(let i=0;;i+=500){
 let q=db.from(table).select(cols).eq("organization_id",org);
 if(table!=="lesson_schedules")q=q.gte("lesson_date",from).lte("lesson_date",to);
 if(table==="student_compensation_lessons")q=q.in("status",["planned","completed"]);
 const {data,error}=await q.order("id").range(i,i+499);
 if(error||!data)throw Error("audit");
 rows.push(...data);
 if(data.length<500)return rows;
 }
 }
 const [lessons,attendance,schedules]=await Promise.all([
 read("student_compensation_lessons","id,status,student_id,target_group_id,target_schedule_id,lesson_date,enrollment_id,source_request_id"),
 read("attendance_records","id,student_id,lesson_date,group_id,schedule_id,status"),
 read("lesson_schedules","id,branch_id,start_time")]);
 const byId=new Map<string,any>(schedules.map(s=>[s.id,s]));
 const scoped=lessons.filter(l=>branch==="all"||byId.get(l.target_schedule_id)?.branch_id===branch);
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
 const eligible=scoped.filter(l=>l.lesson_date<today);
 const rows=unmatched(eligible,attendance).map(l=>{
 const s=byId.get(l.target_schedule_id);
 return {pending:l.status==="planned",id:String(l.id),student:String(l.student_id),schedule:l.target_schedule_id as string|null,period:l.enrollment_id as string|null,linked:Boolean(l.source_request_id),date:String(l.lesson_date),time:String(s?.start_time||"").slice(0,5),branch:String(s?.branch_id||"")};
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.time.localeCompare(b.time));
 return {rows,people:new Set(rows.map(r=>r.student)).size,pending:rows.filter(r=>r.pending).length,total:eligible.length};
 }catch{return null}
}
