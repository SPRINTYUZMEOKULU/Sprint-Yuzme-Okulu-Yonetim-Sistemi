import Link from "next/link";
import { redirect } from "next/navigation";
import { assistantAccess } from "./access";
import AssistantWorkspace from "./workspace";
import styles from "./workspace.module.css";

export const metadata = { title: "Yapay Zekâ Asistanı" };

const contextRoots = ["/ogrenciler", "/yoklama", "/telafi-yonetimi", "/gelisim", "/fatura-merkezi", "/hazir-mesajlar", "/veli-paneli", "/veli-devam", "/veli-gelisim"];
const date = (value: string | null) => value ? new Date(value + "T12:00:00Z").toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) : "—";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ ekran?: string }> }) {
  const access = await assistantAccess();
  if (!access) redirect("/yetkisiz");
  const { db, profile } = access;
  const guardian = profile.role === "guardian";
  const owner = profile.role === "owner";
  const { ekran } = await searchParams;
  const path = typeof ekran === "string" && /^\/[a-z0-9/-]{1,175}$/.test(ekran) ? ekran : "";
  const context = contextRoots.find(root => path === root || path.startsWith(root + "/")) ?? "";
  const studentId = path.match(/^\/ogrenciler\/([0-9a-f-]{36})$/i)?.[1];
  const student = owner && studentId ? await db.from("students").select("id,first_name,last_name")
    .eq("organization_id", profile.organization_id).eq("id", studentId).maybeSingle() : null;
  const periods = student?.data ? await db.from("student_enrollments")
    .select("start_date,planned_end_date,status,total_lessons")
    .eq("organization_id", profile.organization_id).eq("student_id", student.data.id)
    .order("start_date", { ascending: false }).limit(4) : null;

  return <main className={styles.page}>
    <header className={styles.hero}>
      <Link href={guardian ? "/veli-paneli" : "/"} className={styles.back}>← {guardian ? "Veli Paneli" : "Ana Sayfa"}</Link>
      <h1>Yapay Zekâ Asistanı</h1>
      <p>{guardian ? "Veli Paneli, dersler ve gelişim kayıtları hakkında yardım alın." : "SprintOS’ta bir işlemi öğrenin, öğrenci kaydını inceleyin veya taslak hazırlayın."}</p>
    </header>
    <div className={styles.grid}>
      <AssistantWorkspace context={context} guardian={guardian} owner={owner} aiReady={owner && Boolean(process.env.OPENAI_API_KEY)} />
      <aside className={styles.stack} aria-label="İlgili SprintOS ekranları">
        {student?.data && <section className={styles.card}>
          <h2>{student.data.first_name} {student.data.last_name}</h2>
          <h3>Son kayıt dönemleri</h3>
          {periods?.error ? <p>Kayıt dönemleri yüklenemedi.</p> : periods?.data?.length ? <ul>{periods.data.map((period, index) =>
            <li key={index}>{date(period.start_date)} – {date(period.planned_end_date)} · {period.total_lessons ?? "—"} ders {period.status === "active" ? "· Aktif" : ""}</li>
          )}</ul> : <p>Kayıt dönemi bulunamadı.</p>}
          <Link href={path}>Öğrenci dosyasına dön →</Link>
        </section>}
        <section className={styles.card}>
          <h2>İlgili ekranlar</h2>
          <div className={styles.links}>{guardian ? <>
            <Link href="/portal-rehberi">Veli giriş rehberi →</Link>
            <Link href="/veli-gelisim">Gelişim raporları →</Link>
          </> : <>
            <Link href="/yoklama">Eğitmen gelişim raporları →</Link>
            {["owner", "admin", "accounting"].includes(profile.role) && <Link href="/fatura-merkezi/banka">VakıfBank Excel ve belge eşleştirme →</Link>}
          </>}</div>
        </section>
      </aside>
    </div>
  </main>;
}
