import Link from "next/link";
import { Icons } from "@/app/components/dashboard-icons";
import UiIcon from "@/app/components/ui-icon";
import { headers } from "next/headers";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import CopyLinkButton from "./copy-link-button";
import PreRegistrationCenter from "./pre-registration-center";
import "../dashboard.css";
import "./pre-registration-center.css";
import "./pre-registration-professional.css";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ student?: string; error?: string; updated?: string; status?: string; view?: string; filter?: string; group?: string }>;
type PreStudent = { id:string; student_number:string|null; first_name:string; last_name:string; birth_date:string|null; phone:string|null; guardian_name:string|null; guardian_phone:string|null; preferred_days:string|null; preferred_time:string|null; swimming_level:string|null; registration_source:string|null; registration_note:string|null; created_at:string; branch_id:string|null; preferred_group_id:string|null; preferred_package_id:string|null; status:string };
type ConsentRow = { student_id:string; registration_for:string|null; health_declaration:boolean|null; health_note:string|null; rules_accepted:boolean|null; whatsapp_permission:boolean|null; contact_request:string|null; rules_version:string|null; form_version:string|null; accepted_at:string|null; ip_address:string|null; user_agent:string|null; form_snapshot:unknown };
type ActivityRow = { student_id:string; activity_type:string|null; title:string|null; description:string|null; new_value:unknown; source_type:string|null; performed_at:string|null };

export default async function PreRegistrationsPage({searchParams}:{searchParams?:SearchParams}){
 const profile=await requireProfile(["owner","admin","branch_manager","registration_staff"]); const supabase=await createClient(); const params=searchParams?await searchParams:{}; const initialSelectedId=params.student||null; const selectedGroupId=params.group||null; const initialMainTab=params.view==="archive"?"archive":"pending"; const initialFilter=params.filter==="today"?"today":params.filter==="health"?"health":"all";
 const results=await Promise.all([
  supabase.from("students").select("id,student_number,first_name,last_name,birth_date,phone,guardian_name,guardian_phone,preferred_days,preferred_time,swimming_level,registration_source,registration_note,created_at,branch_id,preferred_group_id,preferred_package_id,status").eq("organization_id",profile.organization_id).eq("status","pre_registration").order("created_at",{ascending:false}).limit(250),
  supabase.from("branches").select("id,name").eq("organization_id",profile.organization_id).order("name"),
  supabase.from("training_groups").select("id,name,branch_id,course_type,is_active").eq("organization_id",profile.organization_id).order("name"),
  supabase.from("course_packages").select("id,name,lesson_count,price,is_active,course_type").eq("organization_id",profile.organization_id).order("name"),
  supabase.from("registration_consents").select("student_id,registration_for,health_declaration,health_note,rules_accepted,whatsapp_permission,contact_request,rules_version,form_version,accepted_at,ip_address,user_agent,form_snapshot").eq("organization_id",profile.organization_id).order("accepted_at",{ascending:false}).limit(500),
 ]);
 if(results.some(row=>row.error)) return <main className="operationPage"><h1>Ön Kayıt Merkezi</h1><p role="alert">Başvurular yüklenemedi. Lütfen yeniden deneyin.</p></main>;
 const [{data:students},{data:branches},{data:groups},{data:packages},{data:consents}]=results;
 const allPending=(students||[]) as PreStudent[]; const list=selectedGroupId?allPending.filter(s=>s.preferred_group_id===selectedGroupId):allPending; const consentList=(consents||[]) as ConsentRow[]; const ids=list.map(row=>row.id);
 const batches:string[][]=[];
 for(let i=0;i<ids.length;i+=80)batches.push(ids.slice(i,i+80));
 const logs=await Promise.all(batches.map(batch=>supabase.from("student_activity_logs")
   .select("student_id,activity_type,title,description,new_value,source_type,performed_at")
   .eq("organization_id",profile.organization_id).in("student_id",batch)
   .order("performed_at",{ascending:false}).limit(1000)));
 if(logs.some(row=>row.error))return <main className="operationPage"><h1>Ön Kayıt Merkezi</h1><p role="alert">İşlem geçmişi yüklenemedi. Lütfen yeniden deneyin.</p></main>;
 const activityList=logs.flatMap(row=>row.data||[]) as ActivityRow[];
  const selectedGroup=selectedGroupId?(groups||[]).find(g=>g.id===selectedGroupId)||null:null; const renderedAt = new Date().toISOString();
 const day = new Intl.DateTimeFormat("en-CA", { timeZone:"Europe/Istanbul", year:"numeric", month:"2-digit", day:"2-digit" });
 const today = day.format(new Date(renderedAt));
 const todayIds = list.filter(i => i.created_at && Number.isFinite(Date.parse(i.created_at)) && day.format(new Date(i.created_at)) === today).map(i => i.id);
 const todayCount = todayIds.length; const healthNoteCount=list.filter(student=>Boolean(consentList.find(i=>i.student_id===student.id)?.health_note?.trim())).length; const host=(await headers()).get("host")||""; const protocol=host.includes("localhost")?"http":"https"; const formUrl=`${protocol}://${host}/on-kayit`; const groupQuery=selectedGroupId?`&group=${encodeURIComponent(selectedGroupId)}`:"";
 return <main className="operationPage preRegistrationPage">
  <header className="operationHeader">
   <div><p>SprintOS</p><h1>Ön Kayıt Merkezi</h1></div>
   <Link href="/" className="preDesktopHome"><UiIcon name="home"/> Ana Sayfa</Link>
  </header>
  {selectedGroup?<div className="preRegistrationFlash" role="status"><strong>Seçili eğitim grubu: {selectedGroup.name}</strong><span>Bu gruba bağlı {list.length} bekleyen ön kayıt gösteriliyor. <Link href="/on-kayitlar#pre-registration-center">Tüm ön kayıtları göster</Link></span></div>:null}
  <section className="operationStats preRegistrationStats">
   <Link href={`/on-kayitlar?view=pending&filter=all${groupQuery}#pre-registration-center`} className={`preStatCard ${initialMainTab==="pending"&&initialFilter==="all"?"active":""}`}><Icons.note className="preMetricIcon"/><span>{selectedGroup?"Grubun Bekleyen Başvurusu":"Bekleyen Başvuru"}</span><strong>{list.length}</strong><small>Bekleyenleri göster →</small></Link>
   <Link href={`/on-kayitlar?view=pending&filter=today${groupQuery}#pre-registration-center`} className={`preStatCard ${initialMainTab==="pending"&&initialFilter==="today"?"active":""}`}><Icons.calendar className="preMetricIcon"/><span>Bugün Gelen</span><strong>{todayCount}</strong><small>Bugünkü başvuruları göster →</small></Link>
   <Link href="/on-kayitlar?view=archive#pre-registration-center" className={`preStatCard ${initialMainTab==="archive"?"active":""}`}><Icons.package className="preMetricIcon"/><span>Form Arşivi</span><strong>{consentList.length}</strong><small>Arşivi aç →</small></Link>
   <Link href={`/on-kayitlar?view=pending&filter=health${groupQuery}#pre-registration-center`} className={`preStatCard health ${initialMainTab==="pending"&&initialFilter==="health"?"active":""}`}><Icons.shield className="preMetricIcon"/><span>Sağlık Notu</span><strong className={healthNoteCount?"preStatAttention":"preStatOk"}>{healthNoteCount}</strong><small>Sağlık notu olanları göster →</small></Link>
  </section>
  <div className="preCenterActions">
   <section aria-labelledby="preFormHeading">
    <h2 id="preFormHeading">Ön Kayıt Formu</h2>
    <div className="operationActions preFormLinks">
     <CopyLinkButton url={formUrl}/>
     <Link href="/on-kayit" target="_blank" rel="noreferrer">Formu Aç ↗</Link>
     <Link href="/ayarlar/on-kayit-formu">Form Ayarları</Link>
    </div>
   </section>
   <section aria-labelledby="preOperationsHeading">
    <h2 id="preOperationsHeading">Kayıt İşlemleri</h2>
    <div className="preOperationLinks">
     <Link href="/on-kayitlar/gerceklesmeyen"><Icons.child width={25} height={25}/><span>Kayıt Gerçekleşmedi</span> <UiIcon name="chevronRight"/></Link>
     <Link href="/gruplar"><Icons.users width={25} height={25}/><span>Grupları Yönet</span> <UiIcon name="chevronRight"/></Link>
     <Link href="/deneme-dersleri"><Icons.calendar width={25} height={25}/><span>Deneme Dersleri</span> <UiIcon name="chevronRight"/></Link>
    </div>
   </section>
  </div>
  {params.error&&<div role="alert" className="preRegistrationFlash danger">{params.error}</div>}
  {params.status==="closure_pending"&&<div role="status" className="preRegistrationFlash warning"><strong>Kapatma talebi yönetici onayına gönderildi.</strong><span>Kayıt henüz kapatılmadı. Kararı Onay Merkezi’nden takip edebilirsiniz.</span><Link href="/onay-merkezi?status=pending">Onay Merkezini Aç →</Link></div>}
  {params.updated==="1"&&<div className="preRegistrationFlash" role="status"><strong>✓ Değişiklikler kaydedildi.</strong><span>Ön kayıt güncellendi ve işlem geçmişine eklendi.</span></div>}
  {params.status==="passive"&&<div className="preRegistrationFlash warning" role="status"><strong>Ön kayıt pasife alındı.</strong><span>Kayıt ve elektronik form geçmişi korunuyor.</span></div>}
  {params.status==="archived"&&<div className="preRegistrationFlash danger" role="status"><strong>Ön kayıt listeden silindi.</strong><span>Denetim ve form kayıtları güvenlik amacıyla korunuyor.</span></div>}
  <PreRegistrationCenter key={JSON.stringify([initialSelectedId, initialMainTab, initialFilter, selectedGroupId])} todayIds={todayIds} renderedAt={renderedAt} students={list} branches={branches||[]} groups={groups||[]} packages={packages||[]} consents={consentList} activities={activityList} initialSelectedId={initialSelectedId} initialMainTab={initialMainTab} initialFilter={initialFilter}/>
 </main>;
}
