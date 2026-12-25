import PortalFrame from "@/app/veli-paneli/portal-frame";
import { schedulerHealth,integrationHealthRows } from "@/lib/system/integration-health";
import { attendanceOperationsDb } from "@/lib/attendance/operations-db";
import {auditWindow,makeupAudit} from "@/lib/dashboard/makeup-audit";
import { Suspense } from "react";
import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { Icons } from "@/app/components/dashboard-icons";
import Link from "next/link";
import { assistantProviderConfigured } from "@/lib/assistant/provider";
import { redirect } from "next/navigation";
import { assistantAccess } from "./access";
import AssistantWorkspace from "./workspace";
import styles from "./workspace.module.css";

async function HealthWarning({actor}:{actor:string}){
 let message="Sistem kontrolü yüklenemedi.";
 try{
 const {data,error}=await attendanceOperationsDb().rpc("sprint_system_integration_health",{p_actor:actor});
 if(data&&!error){
 const scheduler=schedulerHealth(data.scheduler);
 const problems=integrationHealthRows(data.checks).filter(r=>r.state==="warning");
 if(scheduler.state==="ok"&&!problems.length)return null;
 message=[scheduler.state==="ok"?"":scheduler.title,...problems.map(p=>p.title+" · "+(p.count??"Kontrol gerekli"))].filter(Boolean).join(" • ");
 }
 }catch{}
 return <Link href="/ayarlar/sistem-kontrolu" style={{display:"block",padding:"14px 16px",borderRadius:16,background:"#fff8e9",border:"1px solid #efcd81",color:"#704704",lineHeight:1.55,marginBottom:12,overflowWrap:"anywhere",textDecoration:"none"}}>
 <strong style={{display:"block"}}>Sistem kontrolü →</strong>{message}</Link>
}

async function MakeupWarning({db,org}:{db:any;org:string}){
 const w=auditWindow(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul"}).format(new Date()));
 const a=await makeupAudit(db,org,w.from,w.to);
 return <Link href={w.href} style={{display:"block",background:"#102e55",color:"#fff",padding:"16px 18px",borderRadius:18,textDecoration:"none",borderLeft:"5px solid #ff9943",marginBottom:12}}>
 <span style={{fontSize:12,color:"#bfdbfe",fontWeight:700}}>TELAFİ KONTROLÜ · SON 90 GÜN</span>
 <strong style={{display:"block",fontSize:19,margin:"7px 0"}}>{a?a.rows.length?a.rows.length+" telafi · "+a.people+" öğrenci":"Eksik yoklama bulunmadı":"Kontrol yüklenemedi"}</strong>
 {a&&a.rows.length>0&&<span style={{display:"block",fontSize:14,marginBottom:12}}>{a.pending} telafi hâlâ planlı · {a.rows.length-a.pending} tamamlandı görünüyor. Seansla eşleşen yoklama bulunamadı.</span>}
 <b style={{color:"#99e7ff"}}>Raporu incele →</b></Link>
}

export const metadata = { title: "Yapay Zekâ Asistanı" };

const contextRoots = ["/ogrenciler", "/yoklama", "/telafi-yonetimi", "/gelisim", "/fatura-merkezi", "/hazir-mesajlar", "/veli-paneli", "/veli-devam", "/veli-gelisim"];
const date = (value: string | null) => value ? new Date(value + "T12:00:00Z").toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) : "—";

import UiIcon from "@/app/components/ui-icon";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ ekran?: string; islem?: string; hatirlatma?: string; child?:string; previewGuardian?:string }> }) {
  const access = await assistantAccess();
  if (!access) redirect("/yetkisiz");
  const { db, profile } = access;
  const guardian = profile.role === "guardian";
  const owner = profile.role === "owner";
  const canDraft = owner || profile.role === "coach";
  const canManageCompensation = ["owner", "admin", "branch_manager"].includes(profile.role);
  const finance = ["owner", "admin", "accounting"].includes(profile.role);
  const levels = canDraft ? await db.from("swimming_levels").select("id,name")
    .eq("organization_id", profile.organization_id).eq("is_active", true).order("sort_order").order("name") : null;

  const { ekran, islem, hatirlatma, child, previewGuardian } = await searchParams;
  const portalParams=new URLSearchParams();
  if(typeof child==="string") portalParams.set("child",child);
  if(!guardian && typeof previewGuardian==="string") portalParams.set("previewGuardian",previewGuardian);
  const portalUrl=(route:string)=>route+(portalParams.size?"?"+portalParams:"");
  const reminderId = owner && islem === "mesaj" && typeof hatirlatma === "string" && /^[a-f0-9-]{36}$/i.test(hatirlatma) ? hatirlatma : undefined;
  const path = typeof ekran === "string" && /^\/[a-z0-9/-]{1,175}$/.test(ekran) ? ekran : "";
  const context = contextRoots.find(root => path === root || path.startsWith(root + "/")) ?? "";
  const studentId = path.match(/^\/ogrenciler\/([0-9a-f-]{36})$/i)?.[1];
  const student = !guardian && studentId ? await db.from("students").select("id,first_name,last_name")
    .eq("organization_id", profile.organization_id).eq("is_deleted", false).eq("id", studentId).maybeSingle() : null;
  const periods = owner && student?.data ? await db.from("student_enrollments")
    .select("start_date,planned_end_date,status,total_lessons")
    .eq("organization_id", profile.organization_id).eq("student_id", student.data.id)
    .order("start_date", { ascending: false }).limit(4) : null;

  const contextStudent = student?.data ? { id: student.data.id, name: [student.data.first_name, student.data.last_name].filter(Boolean).join(" ") } : undefined;
  const page=<main className={styles.page}>
    {!guardian && portalParams.has("previewGuardian") && <Link className={styles.back} href={portalUrl("/veli-paneli")}><UiIcon name="arrowLeft"/> Veli önizlemesine dön</Link>}
    {guardian && <header className={styles.hero}>
      <Link href={portalUrl("/veli-paneli")} className={styles.back}><UiIcon name="arrowLeft"/> Veli Paneli</Link>
      <h1><Icons.assistant width={32} height={32}/> Sprint Yüzme Okulu Asistanı</h1>
      <p>{guardian ? "Veli Paneli, dersler ve gelişim kayıtları hakkında yardım alın." : "Komut yazın, işlemi kontrol edin ve SprintOS’a kaydedin."}</p>
    </header>}
    {(owner||profile.role==="admin")&&!portalParams.has("previewGuardian")&&<Suspense fallback={<p>Telafiler kontrol ediliyor…</p>}><Suspense fallback={null}><HealthWarning actor={access.userId}/><Link style={{display:"inline-block",padding:"12px 0",fontWeight:700}} href="/ayarlar/sistem-kontrolu/inceleme">İnceleme merkezini aç →</Link></Suspense><MakeupWarning db={db} org={profile.organization_id}/></Suspense>}
    {owner && !portalParams.has("previewGuardian") && <Suspense fallback={<p>Ders hakları kontrol ediliyor…</p>}>
      <LessonWarnings db={db} org={profile.organization_id} />
    </Suspense>}
    <div className={styles.grid}>
      {owner && <nav aria-label="Kurucu kontrolleri" className={styles.ownerLinks}>
        <Link href="/sistem-sagligi"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 21h20L12 3Zm0 6v5m0 3v1"/></svg>Bugünkü tutarsızlıkları göster</Link>
        <Link href="/sistem-sagligi#kontrol"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 21v-2a6 6 0 0 0-12 0v2M9 3a4 4 0 1 0 .01 0M16 4q6 3 0 7m1 3q5 1 5 7"/></svg>Şube kontenjanları ve yenilemeler</Link>
        <Link href="/fatura-merkezi/guvenli"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5h20v14H2zM2 10h20M6 15h4"/></svg>Güvenli ödeme formları</Link>
      </nav>}
      <AssistantWorkspace contextStudent={contextStudent} key={reminderId ?? islem ?? "rehber"} reminderId={reminderId} userId={access.userId} startMessage={islem === "mesaj"} canManageCompensation={canManageCompensation} context={context} guardian={guardian} finance={finance} owner={owner} canDraft={canDraft} aiReady={canDraft && assistantProviderConfigured()} levels={levels?.data ?? []} />
      <details className={styles.relatedScreens}><summary>İlgili ekranlar</summary><aside className={styles.stack} aria-label="İlgili SprintOS ekranları">
        {owner && student?.data && <section className={styles.card}>
          <h2>{student.data.first_name} {student.data.last_name}</h2>
          <h3>Son kayıt dönemleri</h3>
          {periods?.error ? <p>Kayıt dönemleri yüklenemedi.</p> : periods?.data?.length ? <ul>{periods.data.map((period, index) =>
            <li key={index}>{date(period.start_date)} – {date(period.planned_end_date)} · {period.total_lessons ?? "—"} ders {period.status === "active" ? "· Aktif" : period.status === "scheduled" ? "· İleri tarihli yenileme" : ""}</li>
          )}</ul> : <p>Kayıt dönemi bulunamadı.</p>}
          <Link href={path}>Öğrenci dosyasına dön →</Link>
        </section>}
        <section className={styles.card}>
          <h2>İlgili ekranlar</h2>
          <div className={styles.links}>{guardian ? <>
            <Link href={portalUrl("/portal-rehberi")+(portalParams.size?"&":"?")+"from=portal"}>Veli giriş rehberi →</Link>
            <Link href={portalUrl("/veli-devam")}>Dersler ve yoklama →</Link>
            <Link href={portalUrl("/veli-gelisim")}>Gelişim raporları →</Link>
          </> : <>
            <Link href="/yoklama">Yoklama ve öğrenci gelişim raporu →</Link>
            <Link href="/hazir-mesajlar#ready-message-body">Hazır Mesajlar →</Link>
            <Link href="/bildirimler">Bildirim Merkezi →</Link>
            {canManageCompensation && <Link href="/telafi-yonetimi">Telafi Yönetimi →</Link>}
            {finance && <><Link href="/fatura-merkezi/banka#dekont-dogrula">Dekont doğrula →</Link><Link href="/fatura-merkezi/esmm-hazirlik">İşNet canlı kesim hazırlığı →</Link></>}
          </>}</div>
        </section>
      </aside></details>
    </div>
  </main>;
 return guardian?<PortalFrame context={portalParams.toString()}>{page}</PortalFrame>:page;
}


async function LessonWarnings({db,org}:{db:NonNullable<Awaited<ReturnType<typeof assistantAccess>>>["db"];org:string}) {
  try {
    const periods: Array<{id:string;student_id:string;start_date:string|null;total_lessons:number|null;used_lessons:number|null;students:any}> = [];
    for(let offset=0;;offset+=500){
      const {data,error}=await db.from("student_enrollments")
        .select("id,student_id,group_id,start_date,planned_end_date,total_lessons,used_lessons,students!inner(first_name,last_name)")
        .eq("organization_id",org).eq("status","active").eq("students.status","active")
        .eq("students.organization_id",org).eq("students.is_deleted",false)
        .order("id").range(offset,offset+499);
      if(error||!data)throw Error();
      periods.push(...data);
      if(data.length<500)break;
    }
    if(!periods.length)return null;
    const ctx=await loadLessonRightsContext(db,org,periods.map(e=>e.student_id));
    const warnings=periods.flatMap(e=>{
      const r=rightsForEnrollment(ctx,e);
      const size=Number(e.total_lessons);
      if(!(size>0 && r.used+r.total>size))return [];
      const completed=ctx.compensations.filter(c=>c.student_id===e.student_id&&c.enrollment_id===e.id&&c.status==="completed");
      const previous=completed.filter(c=>c.lesson_date&&ctx.cancellations.some(l=>l.student_id===e.student_id&&e.start_date&&l.old_value?.cancelled_lesson_date<e.start_date&&l.new_value?.compensation_date===c.lesson_date));
      const student=Array.isArray(e.students)?e.students[0]:e.students;
      const note=previous.length ? previous.length+" telafinin tarihi paket başlangıcından önceki bir iptal kaydıyla eşleşiyor. Bu telafi ek hak olabilir. Kaynak dersi kontrol edin."
        : completed.length && !Number(e.used_lessons) ? "Telafiler tamamlanmış ancak normal ders sayacı sıfır. Ek hakları ve yoklamayı kontrol edin."
        : "Ek hak, iptal ve ders hareketlerini karşılaştırın.";
      return [<div key={e.id} style={{paddingBlock:12,borderTop:"1px solid #edd5a2"}}>
        <strong>{student?.first_name} {student?.last_name} · {size} derslik paket</strong>
        <div>İşlenen {r.used} ({completed.length} telafi dahil) · Kalan {r.normal} normal + {r.compensation} telafi</div>
        <div>{note}</div>
        <Link style={{display:"inline-block",paddingBlock:10,color:"#154982"}} href={"/ogrenciler/"+e.student_id+"#ders-hareketleri"}>Ders hareketlerini incele →</Link>
      </div>];
    });
    if(!warnings.length)return null;
    return <section aria-label="Ders hakkı uyarıları" style={{background:"#fff8ec",border:"1px solid #efd197",borderRadius:16,padding:16,marginBottom:14,color:"#593809",lineHeight:1.5,overflowWrap:"anywhere"}}>
      <strong role="status">Kontrol gerekli · {warnings.length} aktif dönemde paket toplamı aşılıyor</strong>
      <div>Ek haklar bu farkı açıklayabilir. Bakiyeler değiştirilmedi.</div>
      {warnings.slice(0,3)}{warnings.length>3&&<details><summary>Diğer kayıtları göster ({warnings.length-3})</summary>{warnings.slice(3)}</details>}
    </section>;
  } catch {
    return <p role="status">Ders hakları kontrol edilemedi. <Link href="/kayit-yenilemeleri">Kayıt yenilemelerini açın</Link></p>;
  }
}
