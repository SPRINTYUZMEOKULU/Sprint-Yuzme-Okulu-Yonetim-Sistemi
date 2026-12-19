import Link from "next/link";
import {requireProfile} from "@/lib/auth/profile";
import {attendanceOperationsDb} from "@/lib/attendance/operations-db";
import {loadPortalReadiness} from "@/lib/guardian/readiness";
import {auditWindow,makeupAudit} from "@/lib/dashboard/makeup-audit";
import {sprintAgeLabel} from "@/lib/sprint-age";
import Review,{type Item} from "./review";
export const dynamic="force-dynamic";

async function load(org:string){
 const db=attendanceOperationsDb();
 const w=auditWindow(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date()));
 async function all(table:string,columns:string,filter?:(q:any)=>any){
  const rows:any[]=[];
  for(let i=0;;i+=500){
   let q:any=db.from(table).select(columns).eq("organization_id",org);
   if(filter)q=filter(q);
   const {data,error}=await q.order("id").range(i,i+499);
   if(error||!data)throw Error("read");
   rows.push(...data);
   if(data.length<500)return rows;
  }
 }
 const portalTask=loadPortalReadiness(db,org);
 const [audit,portal,students,branches,requests,plans,events,periods,guardians,links]=await Promise.all([
  makeupAudit(db,org,w.from,w.to),portalTask,
  all("students","id,student_number,first_name,last_name,birth_date,status,branch_id",q=>q.eq("is_deleted",false)),
  all("branches","id,name"),
  all("lesson_adjustment_requests","id,student_id,requested_at",q=>q.eq("request_type","individual_compensation").eq("status","approved")),
  all("student_compensation_lessons","id,source_request_id",q=>q.not("source_request_id","is",null)),
  all("student_activity_logs","id,student_id,source_id,old_value,new_value",q=>q.eq("activity_type","lesson_cancellation_compensation").gte("old_value->>cancelled_lesson_date",w.from).lte("old_value->>cancelled_lesson_date",w.to)),
  all("student_enrollments","id,student_id,status,created_at,start_date,planned_end_date,total_lessons,used_lessons"),
  all("guardians","id,auth_user_id,login_enabled,is_active"),
  (async()=>{const out:any[]=[];const p=await portalTask;const ids=p.rows.filter(r=>!r.hasPortal).map(r=>r.id);for(let i=0;i<ids.length;i+=80){const {data,error}=await db.from("guardian_students").select("student_id,guardian_id,portal_access").in("student_id",ids.slice(i,i+80));if(error)throw Error("links");out.push(...data||[])}return out})()
 ]);
 if(!audit)throw Error("audit");
 const names=new Map(students.map(s=>[s.id,s]));
 const pools=new Map(branches.map(b=>[b.id,b.name]));
 const byPeriod=new Map(periods.map(p=>[p.id,p]));
 const linked=new Set(plans.map(p=>p.source_request_id));
 const items:Item[]=[];
 function person(id:string,branch?:string){
  const s=names.get(id);
  return {student:s?String(id):"",name:s?[s.first_name,s.last_name].filter(Boolean).join(" "):"Öğrenci kaydı bulunamadı",number:String(s?.student_number||""),age:s?sprintAgeLabel(s.birth_date):"",pool:String(pools.get(branch||s?.branch_id)||"Şube belirsiz"),active:s?.status==="active"};
 }
 const pairs=new Map<string,string>();
 for(const e of events){
  const src=audit.rows.find(r=>r.student===e.student_id&&r.schedule&&r.schedule===e.source_id&&r.date===e.old_value?.cancelled_lesson_date);
  if(!src)continue;
  pairs.set(src.id,"İptal kaydı var"+(e.new_value?.compensation_date?" · Yeni tarih "+fmt(e.new_value.compensation_date):""));
  const next=audit.rows.filter(r=>src.period&&r.period===src.period&&r.student===src.student&&r.date===e.new_value?.compensation_date&&r.id!==src.id&&(!e.new_value?.target_schedule_id||r.schedule===e.new_value.target_schedule_id));
  if(next.length===1)pairs.set(next[0].id,fmt(src.date)+" iptaliyle olası eşleşme");
 }
 for(const r of audit.rows){
  const p=byPeriod.get(r.period);
  const finish=p?.student_id===r.student?p.planned_end_date:null;
  items.push({...person(r.student,r.branch),key:r.id,kind:0,date:r.date,flag:pairs.has(r.id),pending:r.pending,late:Boolean(finish&&r.date>finish),title:fmt(r.date)+" · "+(r.time||"Saat belirsiz"),note:(r.pending?"Planlı · Yoklama bekliyor · ":"Tamamlandı · ")+(pairs.get(r.id)||(r.linked?"Talebe bağlı":"Talep bağlantısı yok"))+(finish?" · Dönem bitişi "+fmt(finish):""),href:r.time&&r.branch?"/yoklama?"+new URLSearchParams({branchId:r.branch,date:r.date,time:r.time}):""});
 }
 for(const r of requests)if(!linked.has(r.id)){
  const d=r.requested_at?new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date(r.requested_at)):"";
  items.push({...person(r.student_id),key:r.id,kind:1,date:d,title:"Talep · "+fmt(d),note:"Onaylı talebe bağlı telafi planı bulunamadı."});
 }
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date());
 for(const r of portal.rows){
  const base=person(r.id);
  const family=links.filter(l=>l.student_id===r.id&&guardians.some(g=>g.id===l.guardian_id));
  const reason=!family.length?"Veli bağlantısı yok":family.some(l=>l.portal_access&&guardians.some(g=>g.id===l.guardian_id&&g.login_enabled&&g.is_active&&!g.auth_user_id))?"Giriş hesabı yok":"Portal iznini ve profili kontrol edin";
  const birth=names.get(r.id)?.birth_date;
  const adult=!!birth&&birth<=(Number(today.slice(0,4))-18)+today.slice(4);
  if(!r.hasPortal)items.push({...base,adult,key:r.id,kind:2,flag:r.awaitingStart,title:reason,note:(adult?"Yetişkin · Kendi erişimini doğrulayın. ":"")+(r.awaitingStart?"Başlangıç bekliyor":adult?"":"Veli bağlantısını ve giriş hesabını kontrol edin.")});
  if(r.missingPackage||r.missingPeriod){
   const p=periods.filter(e=>e.student_id===r.id&&["active","scheduled"].includes(e.status)).sort((a,b)=>Number(b.status==="active")-Number(a.status==="active")||String(b.created_at).localeCompare(String(a.created_at)))[0];
   items.push({...base,key:r.id,kind:3,title:p?fmt(p.start_date)+" – "+fmt(p.planned_end_date):"Dönem eksik",note:(r.awaitingStart?"Başlangıç bekliyor · ":"")+(p?"Paket veya ödeme planı eksik":"Kayıt dönemini kontrol edin.")});
  }
 }
 return {items,from:fmt(w.from),to:fmt(w.to),report:w.href};
}
function fmt(d:string){return d?d.split("-").reverse().join("."):"—"}
export default async function Page(){
 const profile=await requireProfile(["owner","admin"]);
 const data=profile.organization_id?await load(profile.organization_id).catch(()=>null):null;
 return data?<Review {...data}/>:<main style={{padding:24}}><h1>İnceleme merkezi</h1><p role="alert">Kontrol verileri tam alınamadı. Liste gösterilemiyor.</p><Link href="/ayarlar/sistem-kontrolu">Sistem kontrolüne dön</Link></main>;
}