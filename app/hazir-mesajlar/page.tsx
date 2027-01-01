import { loadConfirmations } from "@/lib/registrations/confirmation";
import { realStudent, periodColumns, bestPeriod, describePeriod, todayTR, type Info } from "@/lib/messaging/target";
import { periodFields } from "@/lib/messaging/record-fields";
import { guardianBulletinNumbers } from "./actions";
import { compensationMessageDates } from "@/lib/messaging/compensation-fields";
import { settingsAdmin } from "@/lib/settings/server";
import { loadMessageTemplates } from "@/lib/messaging/settings-catalog";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import MessageCenter from "./message-center";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";

export default async function ReadyMessagesPage({searchParams}:{searchParams:Promise<{duyuru?:string}>}) {
  const scope=(await searchParams).duyuru;
  const profile = await requireProfile(["owner","admin","branch_manager","registration_staff","accounting","coach"]);
  const organizationId = profile.organization_id;
  if (!organizationId) throw new Error("Organizasyon bilgisi bulunamadı.");
  const supabase = await createClient();
  const templateDb = profile.is_active ? settingsAdmin() : supabase;

  const canEdit = profile.is_active && (["owner", "admin"].includes(profile.role) || profile.is_super_user);
  const canDirectWhatsApp = ["owner","admin","branch_manager","registration_staff"].includes(profile.role);
  const whatsappApiReady = canDirectWhatsApp && Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
    process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
  );

  const [branchesRes, groupsRes, schedulesRes, studentsRes, membershipsRes, plansRes, editRes, templates] = await Promise.all([
    supabase.from("branches").select("id,name,is_active").eq("organization_id",organizationId).eq("is_active",true).order("name"),
    supabase.from("training_groups").select("id,name,branch_id,course_type,is_active").eq("organization_id",organizationId).eq("is_active",true).order("name"),
    supabase.from("lesson_schedules").select("id,group_id,branch_id,weekday,start_time,end_time,is_active").eq("organization_id",organizationId).eq("is_active",true).order("weekday").order("start_time"),
    supabase.from("students").select("id,student_number,first_name,last_name,guardian_name,phone,guardian_phone,branch_id,preferred_group_id,status").eq("organization_id",organizationId).eq("status","active").eq("is_active",true).eq("is_deleted",false).order("first_name"),
    supabase.from("student_group_memberships").select("student_id,group_id,is_active,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false).eq("organization_id",organizationId).eq("is_active",true),
    supabase.from("student_attendance_plans").select("student_id,enrollment_id,group_id,selected_weekdays,is_active,start_date,normal_planned_end_date,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false).eq("organization_id",organizationId).eq("is_active",true).order("created_at",{ascending:false}),
    canEdit ? templateDb.from("message_templates").select("template_key,title,body,version")
      .eq("organization_id", organizationId).eq("is_active", true).order("title") : Promise.resolve({ data: null, error: null }),
    loadMessageTemplates(templateDb, organizationId),
  ]);

  const compensationDates: Record<string, ReturnType<typeof compensationMessageDates>> = {};
  const records: Record<string,Record<string,string|null>> = {};
  const latestPlans = new Map((plansRes.data || []).slice().reverse().map(plan=>[plan.student_id,plan] as const));
  let missingDates = false;
  const scopedBranch=scope!==undefined ? branchesRes.data?.find(b=>b.id===scope):undefined;
  if(scope!==undefined&&!scopedBranch)return <main>Şube doğrulanamadı. <Link href="/tesis-sezon-yonetimi">Şube seçimine dön</Link></main>;
  const details:Record<string,Info>={};
  const today=todayTR();
  const people=(studentsRes.data||[]).filter(realStudent).filter(s=>!scopedBranch||s.branch_id===scopedBranch.id);
  const activeIds = people.map(student => student.id);
  // Keep verification separate from the roster; never use an unverified fallback number.
  const verification = (async()=>{
    if(!canDirectWhatsApp||!profile.is_active)return null;
    const verified:Record<string,string>={};
    try{
      for(let i=0;i<activeIds.length;i+=100) Object.assign(verified,await guardianBulletinNumbers(activeIds.slice(i,i+100)));
      return verified;
    }catch{return null}
  })();
  const branchByStudent=new Map(people.map(s=>[s.id,s.branch_id] as const));
  const groupNames=new Map((groupsRes.data||[]).map(g=>[g.id,g.name] as const));
  async function loadBatch(offset:number) {
    const batch = activeIds.slice(offset, offset + 100);
    const periods = await supabase.from("student_enrollments").select(periodColumns)
      .eq("organization_id", organizationId).in("status", ["active","completed","scheduled"]).in("student_id", batch)
      .order("created_at", { ascending: false }).order("id");
    if (periods.error) { missingDates = true; return; }
    const current = new Map<string, NonNullable<typeof periods.data>[number]>();
    for (const id of batch) {
      const branch=branchByStudent.get(id);
      const period=bestPeriod(periods.data.filter(p=>p.student_id===id&&(!p.branch_id||p.branch_id===branch)),today);
      if(period){
        current.set(id,period);
        details[id]=describePeriod(period,today);
      }
    }
    if (!current.size) return;
    const notices = canDirectWhatsApp && profile.is_active && !scope
      ? await loadConfirmations(supabase,organizationId!,batch) : {};
    const lessons = await supabase.from("student_compensation_lessons").select("enrollment_id,lesson_date,status,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false)
      .eq("organization_id", organizationId).eq("status", "planned")
      .in("enrollment_id", [...current.values()].map(period => period.id))
      .order("lesson_date", { ascending: false });
    if (lessons.error) missingDates = true;
    for (const period of current.values()) {
      const planned = lessons.error ? null : (lessons.data || []).filter(lesson => lesson.enrollment_id === period.id);
      records[period.student_id] = {
        kayit_onayi:notices[period.student_id] || null,
        ...periodFields(period,latestPlans.get(period.student_id),planned),
        kayit_grubu:groupNames.get(period.group_id) || null,
      };
      if(planned) compensationDates[period.student_id] = compensationMessageDates(period.planned_end_date,planned);
    }
  }

  for(let offset=0;offset<activeIds.length;offset+=200){
    await Promise.all([loadBatch(offset),offset+100<activeIds.length?loadBatch(offset+100):undefined]);
  }
  const verified=await verification;
  const loadError = branchesRes.error || groupsRes.error || schedulesRes.error || studentsRes.error || membershipsRes.error || plansRes.error;

  return (
    <main className={styles.shell}>
      <section className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>SPRİNT YÜZME OKULU · İLETİŞİM MERKEZİ</p>
          <h1>Hazır Mesajlar & Toplu İletişim</h1>
          <p>Şube, grup ve seans bazlı toplu mesaj hazırlayın; tüm operasyonlarda aynı akıllı mesaj dilini kullanın, afiş ekleyin ve WhatsApp gönderimlerini tek merkezden yönetin.</p>
        </div>
        <Link href="/" className={styles.back}>Yönetim paneline dön</Link>
      </section>

      {!loadError && missingDates && <div className={styles.error} role="alert">Bazı öğrencilerin dönem veya telafi tarihleri yüklenemedi. Tarih içeren mesajları göndermeden önce sayfayı yenileyip alıcı listesini kontrol edin.</div>}
      {loadError ? (
        <div className={styles.error}>Veriler yüklenemedi: {loadError.message}</div>
      ) : (
        <MessageCenter key={scopedBranch?.id||"general"} noticeBranch={scopedBranch?.id}
          verified={verified} allowBulletins={canDirectWhatsApp}
          assistantUserId={profile.role === "owner" ? profile.id : undefined}
          templates={templates}
          editableTemplates={canEdit ? editRes.data ?? [] : null}
          records={records}
          compensationDates={compensationDates}
          branches={scopedBranch?[scopedBranch]:branchesRes.data || []}
          groups={groupsRes.data || []}
          schedules={schedulesRes.data || []}
          students={people} details={details}
          memberships={membershipsRes.data || []}
          attendancePlans={plansRes.data || []}
          whatsappApiReady={whatsappApiReady}
        />
      )}
    </main>
  );
}
