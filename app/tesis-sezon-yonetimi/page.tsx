import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { isLessonDate } from "@/lib/personnel/sessions";
import { createClient } from "@/lib/supabase/server";
import UstGezinme from "@/app/components/UstGezinme";
import TesisSezonYonetimi from "@/app/operasyon-plani/tesis-sezon-yonetimi";

export const dynamic = "force-dynamic";

export default async function TesisSezonPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireProfile(["owner", "admin", "branch_manager"]);
  if (!profile.organization_id) return <main>Organizasyon bilgisi bulunamadı.</main>;
  const supabase = await createClient();
  const params = await searchParams;
  const [branchesResult, groupsResult, pausesResult] = await Promise.all([
    supabase.from("branches").select("id,name").eq("organization_id", profile.organization_id).eq("is_active", true).order("name"),
    supabase.from("training_groups").select("id,branch_id,name").eq("organization_id", profile.organization_id).eq("is_active", true).order("name"),
    supabase.from("facility_season_pauses").select("id,branch_id,closure_date,estimated_open_date")
      .eq("organization_id", profile.organization_id).eq("status", "closed").order("closure_date", { ascending: false }),
  ]);
  const branches = branchesResult.data || [];
  const groups = groupsResult.data || [];
  const rawPauses = pausesResult.data || [];
  const counts = new Map<string, number>();
  const snapshots = rawPauses.length
    ? await supabase.from("facility_pause_student_snapshots").select("pause_id,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false)
      .eq("organization_id", profile.organization_id).in("pause_id", rawPauses.map((pause) => pause.id))
    : { data: [], error: null };
  for (const snapshot of snapshots.data || []) counts.set(snapshot.pause_id, (counts.get(snapshot.pause_id) || 0) + 1);
  const pauses = rawPauses.map((pause) => ({ ...pause, affected: snapshots.error ? undefined : counts.get(pause.id) || 0 }));
  const [people,plans]=await Promise.all([
    supabase.from("students").select("id,branch_id").eq("organization_id",profile.organization_id).eq("status","active").eq("is_active",true).eq("is_deleted",false),
    supabase.from("student_enrollments").select("student_id,branch_id,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false).eq("organization_id",profile.organization_id).eq("status","active")
  ]);
  const options=branches.map(b=>{
    const ids=new Set((people.data||[]).filter(s=>s.branch_id===b.id).map(s=>s.id));
    return {...b,people:ids.size,plans:(plans.data||[]).filter(e=>e.branch_id===b.id&&ids.has(e.student_id)).length};
  });
  const branch = branches.find((item) => item.id === params.sube);
  const back = new URLSearchParams({ kapsam: "gruplar" });
  if (typeof params.tarih === "string" && isLessonDate(params.tarih)) back.set("tarih", params.tarih);
  if (branch) back.set("sube", branch.id);
  if (typeof params.oturum === "string" && /^[0-9a-f-]{36}$/i.test(params.oturum)) back.set("oturum", params.oturum);
  if (params.yoklama === "gelen") back.set("yoklama", "gelen");

  return <>
    <UstGezinme />
    <main style={{ minHeight: "100dvh", background: "#f4f7fb", padding: "20px 14px 60px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: "4px 0", fontSize: "clamp(1.4rem, 6vw, 1.8rem)", color: "#13233f" }}>Şube ve tatil yönetimi</h1>
            <p style={{ margin: 0, color: "#65758d" }}>Kapanış tarihlerini seçin ve ders planındaki değişiklikleri önizleyin.</p>
          </div>
          <Link href={`/operasyon-plani?${back}`} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, padding: "8px 12px", border: "1px solid #d5e0ee", borderRadius: 10, background: "#fff", color: "#0c4eab", fontWeight: 750 }}>
            ← Operasyon Planına dön
          </Link>
        </header>
        {people.error || plans.error || branchesResult.error || groupsResult.error || pausesResult.error
          ? <p role="alert">Tesis veya kapanış bilgileri yüklenemedi. Sayfayı yenileyip tekrar deneyin.</p>
          : <TesisSezonYonetimi branches={options} groups={groups} pauses={pauses} initialBranchId={branch?.id} />}
      </div>
    </main>
  </>;
}
