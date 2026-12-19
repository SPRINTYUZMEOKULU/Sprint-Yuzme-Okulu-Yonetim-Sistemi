"use server";
import {assistantAccess} from "./access";
import {assistantModuleAllowed} from "./module-access";
import {loadLessonRightsContext,rightsForEnrollment} from "@/lib/students/lesson-rights-context";
import {sprintAgeLabel} from "@/lib/sprint-age";
import {normalizeAssistantText} from "@/lib/assistant/commands";
import {startsAfterToday} from "@/lib/students/start-status";

export async function voiceStudent(name:string){
 const a=await assistantAccess();
 if(!a||!["owner","admin","branch_manager"].includes(a.profile.role)||!await assistantModuleAllowed(a.userId,a.profile.organization_id,a.profile.role,"students")) throw Error("Yetki gerekli");
 const org=a.profile.organization_id;
 const key=(s:string)=>normalizeAssistantText(s).replace(/[^a-z0-9]+/g," ").trim();
 if(typeof name!=="string"||name.length>120||key(name).length<3)return [];
 const hits:Array<{id:string;full:string;student_number:string|number|null;birth_date:string|null;branch_id:string|null}>=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await a.db.from("students").select("id,first_name,last_name,birth_date,student_number,branch_id").eq("organization_id",org).eq("is_deleted",false).eq("status","active").order("id").range(offset,offset+499);
  if(error||!data)throw Error();
  for(const s of data){
   const full=[s.first_name,s.last_name].filter(Boolean).join(" ");
   if(key(full)===key(name))hits.push({...s,full});
  }
  if(data.length<500)break;
 }
 if(!hits.length)return [];
 const ctx=await loadLessonRightsContext(a.db,org,hits.map(s=>s.id));
 return Promise.all(hits.map(async s=>{
  const {data,error}=await a.db.from("student_enrollments").select("id,student_id,group_id,branch_id,status,total_lessons,used_lessons,start_date,planned_end_date,start_confirmation_required,actual_started_at").eq("organization_id",org).eq("student_id",s.id).eq("status","active");
  if(error||!data)throw Error();
  const e=data.length===1?data[0]:null;
  const r=e?rightsForEnrollment(ctx,e):null;
  const waiting=e&&startsAfterToday(e,ctx.today);
  const text=!r||!e?(data.length?"Birden fazla aktif dönem var. Öğrenci dosyasını kontrol edin.":"Aktif dönem bulunamadı."):
    (waiting?"Başlangıç onayı veya başlangıç tarihi bekleniyor. ":"")+r.normal+" normal ders ve "+r.compensation+" telafi hakkı görünüyor. Toplam "+r.total+" ders."+
    (r.used+r.total>Number(e.total_lessons)?" Paket toplamı aşılıyor. Ek hakları ve telafi kayıtlarını kontrol edin.":"")+
    (r.endDate&&r.endDate<ctx.today?" Planlanan bitiş tarihi geçti.":"");
  return {id:s.id,label:s.full+" · "+sprintAgeLabel(s.birth_date)+" · No "+(s.student_number||"—"),text,period:e?.start_date||"",branch:e?.branch_id||s.branch_id,group:e?.group_id||null,eligible:Boolean(e&&!waiting)};
 }));
}
