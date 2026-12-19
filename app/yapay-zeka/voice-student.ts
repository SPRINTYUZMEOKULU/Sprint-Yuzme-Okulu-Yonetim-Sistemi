"use server";
import {auditWindow,makeupAudit} from "@/lib/dashboard/makeup-audit";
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

import {loadPaymentCenter} from "@/app/odemeler/load-payment-center";
import {loadStudentCenter} from "@/app/ogrenciler/load-student-center";
import {sessionClock} from "@/lib/personnel/sessions";
import {GET as dailyDashboard} from "@/app/api/dashboard/live/route";


type Answer={text:string;rows:{label:string;href:string}[]};
export async function voiceReport(kind:"payment"|"search"|"daily"|"ending"|"attendance",term:string):Promise<Answer>{
 const answer=(text:string,rows:Answer["rows"]=[])=>({text,rows});
 const a=await assistantAccess();
 if(!a||!["owner","admin"].includes(a.profile.role)||!["payment","search","daily","ending","attendance"].includes(kind)||typeof term!=="string"||term.length>120)return answer("Bu sorgu için yetkiniz yok.");
 const org=a.profile.organization_id;
 const allowed=(mod:string)=>assistantModuleAllowed(a.userId,org,a.profile.role,mod);
 if(!await allowed(kind==="payment"?"finance":"students"))return answer("Bu modüle erişim yetkiniz yok.");
 const key=(v:string)=>normalizeAssistantText(v).replace(/[^a-z0-9]+/g," ").trim();
 const q=key(term);
 const today=sessionClock().date;
 const name=(s:{first_name?:string|null;last_name?:string|null})=>[s.first_name,s.last_name].filter(Boolean).join(" ");
 if(kind==="payment"){
  if(q.length<3)return answer("Öğrencinin adını ve soyadını söyleyin.");
  const {preparedStudents}=await loadPaymentCenter(org);
  const found=preparedStudents.filter(s=>key(name(s))===q);
  if(found.length!==1)return answer(found.length?"Aynı isimde birden fazla öğrenci var. Ödeme Merkezinden kontrol edin.":"Tam ad eşleşmedi. Ad ve soyadı ek kullanmadan söyleyin.");
  const s=found[0];
  if(!s.enrollment_id||!(s.package_price>0))return answer("Paket tutarı veya dönem doğrulanamadı. Ödeme Merkezini kontrol edin.");
  const tl=(n:number)=>new Intl.NumberFormat("tr-TR",{maximumFractionDigits:2}).format(n)+" lira";
  return answer(name(s)+" için paket tutarı "+tl(s.package_price)+", ödenen "+tl(s.total_paid)+", kalan "+tl(s.remaining_payment)+"."+
   (s.extra_debt>0?" Ek borç "+tl(s.extra_debt)+".":"")+(s.renewal_balance?" Yenileme döneminde kalan "+tl(s.renewal_balance.remaining)+".":""),
   [{label:"Ödeme Merkezi",href:"/odemeler"}]);
 }
 if((kind==="daily"||kind==="attendance")&&!await allowed("attendance"))return answer("Yoklama yetkisi gerekli.");
 const window90=auditWindow(today);
 const [response,audit]=await Promise.all([kind==="search"?null:dailyDashboard(),kind==="daily"?makeupAudit(a.db,org,window90.from,window90.to):null]);
 const daily=response?.ok?await response.json():null;
 if(kind!=="search"&&daily?.date!==today)return answer("Bugünün bilgileri doğrulanamadı. Lütfen tekrar deneyin.");
 if(kind==="attendance"){
  if(!Array.isArray(daily.sessions)||!daily.sessions.every((x:{missingCount:number;attendanceCount:number})=>Number.isInteger(x.missingCount)&&Number.isInteger(x.attendanceCount)))return answer("Bugünün yoklamalarını doğrulayamadım.");
  type Group={id:string;branchName:string;startTime:string;groupName:string;missingCount:number;attendanceCount:number};
  const sessions:Group[]=daily.sessions;
  const pending=sessions.filter(x=>x.missingCount>0);
  const saved=sessions.filter(x=>x.attendanceCount>0&&!x.missingCount);
  const missing=pending.reduce((sum,x)=>sum+x.missingCount,0);
  const summary=pending.length ? "Bugünkü yoklamalar henüz tamamlanmadı. "+pending.length+" grupta "+missing+" yoklama kaydı eksik." : saved.length ? "Bugün yoklama gereken tüm grupların kayıtları tamamlandı." : "Bugün yoklama bekleyen grup veya kaydedilmiş yoklama görünmüyor.";
  return answer(summary,pending.map(x=>({label:x.startTime+" · "+x.branchName+" · "+x.groupName+" — "+x.missingCount+" eksik",href:"/yoklama?date="+today+"&scheduleId="+encodeURIComponent(x.id)})));
 }
 const follow=daily?.registrationFollowups;
 if(kind==="daily"){
 if(!daily.program)return answer("Bugünkü program doğrulanamadı.");
 const {slots:count,groups,students:total}=daily.program;
 const slots=groups.map((s:{time:string;branch:string;branchId:string|null;name:string})=>({label:s.time+" · "+s.branch+" · "+s.name,href:"/yoklama?date="+today+"&time="+encodeURIComponent(s.time)+(s.branchId?"&branchId="+encodeURIComponent(s.branchId):"")}));
 return answer("Bugün "+count+" seans, "+slots.length+" grup ve "+total+" farklı öğrenci var. "+(daily.startsAvailable && Array.isArray(follow?.beginningToday)?follow.beginningToday.length+" öğrenci ilk dersine başlıyor. ":"İlk ders listesi alınamadı. ")+(Array.isArray(follow?.endingToday)?follow.endingToday.length+" dönemin bugün bitmesi planlanıyor.":"Bitiş listesi alınamadı.")+(audit?audit.rows.length?" Son 90 günde "+audit.people+" öğrencinin "+audit.rows.length+" telafisinde seansla eşleşen yoklama yok. Bunlardan "+audit.pending+" tanesi hâlâ planlı.":" Son 90 günde yoklaması eksik telafi bulunmadı.":" Telafi kontrolü yüklenemedi."),audit?.rows.length?[{label:"Telafi kontrolü · "+audit.rows.length,href:window90.href},...slots]:slots);
}
 const {preparedStudents,lessonRightsIncomplete}=await loadStudentCenter(org);
 if(lessonRightsIncomplete)return answer("Öğrenci bilgileri tam olarak doğrulanamadı. Tekrar deneyin.");
 const students=preparedStudents.filter(s=>s.status==="active");
 const link=(s:typeof students[number])=>({label:name(s)+" · "+sprintAgeLabel(s.birth_date)+" · "+(s.branch_name||"Şube belirtilmedi"),href:"/ogrenciler/"+s.id});
 if(kind==="search"){
  if(q.length<3)return answer("Aramak için en az üç harf söyleyin.");
  const hits=students.filter(s=>key(name(s)).includes(q));
  return answer(hits.length?hits.length+" aktif öğrenci bulundu. "+hits.slice(0,3).map(name).join(", ")+(hits.length>10?". İlk on sonuç gösteriliyor.":""):"Aktif öğrenci bulunamadı.",hits.slice(0,10).map(link));
 }
 if(!Array.isArray(follow?.endingToday))return answer("Planlanan bitişler doğrulanamadı.");
 const ending:{studentId:string;name:string}[]=follow.endingToday;
 const rows=ending.map(person=>{
   const s=students.find(row=>row.id===person.studentId);
   if(!s)return {label:person.name+" · Dönemi kontrol edin",href:"/ogrenciler/"+person.studentId};
   return {...link(s),label:link(s).label+" · Kalan "+(s.total_remaining_lessons??"belirsiz")+
    (s.end_date&&s.end_date!==today?" · Güncel bitiş "+s.end_date.split("-").reverse().join("."):"")+
    (s.renewal_start_date?" · Yenileme planlı":"")};
 });
 return answer(ending.length?"Bugün bitişi planlanan "+ending.length+" dönem var. "+ending.map(p=>p.name).join(", ")+". Telafi ve kalan hakları kontrol edin.":"Bugün bitişi planlanan aktif dönem yok.",rows);
}
