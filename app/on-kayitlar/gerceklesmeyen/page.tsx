import "@/app/components/secondary-pages.css";
import Link from "next/link";
import {requireProfile} from "@/lib/auth/profile";
import {createClient} from "@/lib/supabase/server";
import {formatDisplayDateTime} from "@/lib/dates/display";
export const dynamic = "force-dynamic";
export default async function ClosedRegistrations() {
  const profile = await requireProfile(["owner", "admin", "branch_manager", "registration_staff"]);
  const client = await createClient();
  const {data: students, error} = await client.from("students").select("id,first_name,last_name,updated_at")
    .eq("organization_id", profile.organization_id).eq("status", "registration_declined").eq("is_deleted", false).order("updated_at", {ascending:false});
  return <main className="sprintSub">
    <header className="sprintSubHead">
      <Link href="/on-kayitlar">← Ön Kayıtlar</Link>
      <h1>Kapanan Başvurular</h1>
      <p>Kayıt gerçekleşmediği için yönetici onayıyla kapatılan başvurular.</p>
    </header>
    <div className="subCount">Başvuru arşivi {!error && <span>{students?.length ?? 0} kayıt</span>}</div>
    {error ? <p role="alert">Başvurular yüklenemedi. Lütfen yeniden deneyin.</p> : !students?.length ? <p>Henüz kapanan başvuru yok.</p> :
    <div style={{display:"grid", gap:12}}>{students.map(student => <article key={student.id} style={{padding:20, border:"1px solid #e2e8f0", borderRadius:14, background:"white"}}>
      <strong>{student.first_name} {student.last_name}</strong><p>Son güncelleme · {formatDisplayDateTime(new Date(student.updated_at))}</p>
      <Link href={`/ogrenciler/${student.id}#islem-gecmisi`}>Dosya ve işlem geçmişi →</Link>
    </article>)}</div>}
  </main>;
}
