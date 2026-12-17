import { Icons } from "@/app/components/dashboard-icons";
import Link from "next/link";
import { assistantProviderConfigured } from "@/lib/assistant/provider";
import { redirect } from "next/navigation";
import { assistantAccess } from "./access";
import AssistantWorkspace from "./workspace";
import styles from "./workspace.module.css";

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
  return <main className={styles.page}>
    {!guardian && portalParams.has("previewGuardian") && <Link className={styles.back} href={portalUrl("/veli-paneli")}><UiIcon name="arrowLeft"/> Veli önizlemesine dön</Link>}
    {guardian && <header className={styles.hero}>
      <Link href={portalUrl("/veli-paneli")} className={styles.back}><UiIcon name="arrowLeft"/> Veli Paneli</Link>
      <h1><Icons.assistant width={32} height={32}/> Sprint Yüzme Okulu Asistanı</h1>
      <p>{guardian ? "Veli Paneli, dersler ve gelişim kayıtları hakkında yardım alın." : "Komut yazın, işlemi kontrol edin ve SprintOS’a kaydedin."}</p>
    </header>}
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
}

