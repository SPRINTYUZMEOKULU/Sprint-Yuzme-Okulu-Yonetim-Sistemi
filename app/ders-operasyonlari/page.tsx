import Link from "next/link";
import MakeupReminders from "./makeup-reminders";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import { filterEffectivelyActiveSchedules } from "@/lib/schedules/effective";
import { isLessonDate } from "@/lib/personnel/sessions";
import { istanbulDate } from "@/lib/enrollment/dates";
import LessonOperationsClient from "./lesson-operations-client";
import OperationSelectionHydrator from "./operation-selection-hydrator";
import OperationSelectionCookieGuard from "./operation-selection-cookie-guard";
import "../dashboard.css";
import "./lesson-operations-professional.css";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseStudentIds(value?: string) {
  return Array.from(
    new Set(
      String(value || "")
        .split(",")
        .map((id) => id.trim())
        .filter((id) => UUID_RE.test(id))
    )
  ).slice(0, 200);
}

export default async function LessonOperationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
  ]);

  const query = await searchParams;
  const requestedStudentIds = parseStudentIds(query.studentIds);
  const supabase = await createClient();
  const organizationId = profile.organization_id;

  if (!organizationId) {
    return <main className="operationPage"><section className="operationCard">Organizasyon bilgisi bulunamadı.</section></main>;
  }

  const [branchesResult, groupsResult, schedulesResult, membershipsResult, selectedStudentsResult, activeStudentsResult, enrollmentsResult, plansResult] = await Promise.all([
    supabase
      .from("branches")
      .select("id,name")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("training_groups")
      .select("id,name,branch_id,course_type")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("lesson_schedules")
      .select("id,group_id,branch_id,weekday,start_time,end_time,is_active")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("weekday")
      .order("start_time"),
    supabase
      .from("student_group_memberships")
      .select("group_id,student_id,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false)
      .eq("organization_id", organizationId)
      .eq("is_active", true),
    requestedStudentIds.length
      ? supabase
          .from("students")
          .select("id,first_name,last_name,status")
          .eq("organization_id", organizationId)
          .eq("status","active").eq("is_active",true).eq("is_deleted",false)
          .in("id", requestedStudentIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("students")
      .select("id,first_name,last_name,is_deleted")
      .eq("organization_id", organizationId)
      .eq("status","active").eq("is_active",true).eq("is_deleted",false),
    supabase
      .from("student_enrollments")
      .select("id,student_id,group_id,start_date,start_confirmation_required,actual_started_at,lesson_weekdays,created_at,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false)
      .eq("organization_id", organizationId)
      .eq("status", "active"),
    supabase.from("student_attendance_plans")
      .select("student_id,enrollment_id,group_id,selected_weekdays,students!inner(status,is_active,is_deleted)").eq("students.status","active").eq("students.is_active",true).eq("students.is_deleted",false)
      .eq("organization_id", organizationId).eq("is_active", true),
  ]);

  const loadError = branchesResult.error || groupsResult.error || schedulesResult.error
    || membershipsResult.error || selectedStudentsResult.error || activeStudentsResult.error || enrollmentsResult.error || plansResult.error;
  if (loadError) {
    return <main className="operationPage"><section className="operationCard">Operasyon verileri yüklenemedi: {loadError.message}</section></main>;
  }

  const activeSchedules = filterEffectivelyActiveSchedules(
    schedulesResult.data || [],
    branchesResult.data || [],
    groupsResult.data || []
  );

  const memberCounts: Record<string, number> = {};
  const activeStudentIds = new Set((activeStudentsResult.data || [])
    .filter((student) => !student.is_deleted).map((student) => student.id));
  const today = istanbulDate();
  const startedMemberships = new Set((enrollmentsResult.data || [])
    .filter((enrollment) => enrollment.start_date && enrollment.start_date <= today
      && (!enrollment.start_confirmation_required || Boolean(enrollment.actual_started_at))
      && (!enrollment.actual_started_at || enrollment.actual_started_at.slice(0, 10) <= today))
    .map((enrollment) => `${enrollment.group_id}:${enrollment.student_id}`));
  const countedMemberships = new Set<string>();
  for (const row of membershipsResult.data || []) {
    if (!row.group_id || !row.student_id) continue;
    const key = `${row.group_id}:${row.student_id}`;
    if (!activeStudentIds.has(row.student_id) || !startedMemberships.has(key) || countedMemberships.has(key)) continue;
    countedMemberships.add(key);
    memberCounts[row.group_id] = (memberCounts[row.group_id] || 0) + 1;
  }

  const validSelectedIds = new Set((selectedStudentsResult.data || []).map((row: any) => row.id));
  const selectedStudentIds = requestedStudentIds.filter((id) => validSelectedIds.has(id));
  if(requestedStudentIds.length!==selectedStudentIds.length)return <main>Seçimde aktif olmayan veya erişilemeyen kursiyer var. <Link href="/ogrenciler">Aktif kursiyerleri yeniden seçin</Link></main>;
  const selectedMemberships = (membershipsResult.data || []).filter((row: any) => selectedStudentIds.includes(row.student_id));
  const selectedGroupIds = Array.from(new Set(selectedMemberships.map((row: any) => row.group_id).filter(Boolean)));
  const groupMap = new Map((groupsResult.data || []).map((row: any) => [row.id, row]));
  const selectedGroupNames = selectedGroupIds.map((id) => groupMap.get(id)?.name).filter(Boolean);
  const requestedDate = query.tarih || query.date || "";
  const cancellationIds = new Set(parseStudentIds(query.seans || query.scheduleId));
  const cancelSchedules = isLessonDate(requestedDate) ? activeSchedules.filter((schedule) => {
    const day = new Date(`${requestedDate}T12:00:00Z`).getUTCDay() || 7;
    return cancellationIds.has(schedule.id) && (schedule.weekday || 7) === day && schedule.group_id;
  }) : [];
  const cancelBranch = cancelSchedules[0]?.branch_id;
  const initialCancellation = cancelBranch
    && cancelSchedules.length === cancellationIds.size
    && cancelSchedules.every((schedule) => schedule.branch_id === cancelBranch)
    && new Set(cancelSchedules.map((schedule) => schedule.group_id)).size === cancelSchedules.length
    ? {
      date: requestedDate,
      branchId: cancelBranch,
      schedules: Object.fromEntries(cancelSchedules.map((schedule) => [schedule.group_id!, schedule.id])),
    } : undefined;
  const initialGroupId = selectedGroupIds.length === 1 ? String(selectedGroupIds[0]) : "";
  const initialBranchId = initialGroupId ? String(groupMap.get(initialGroupId)?.branch_id || "") : "";
  const scopeBranch=initialCancellation?.branchId||query.sube||initialBranchId;
  const scopeGroups=initialCancellation?Object.keys(initialCancellation.schedules):parseStudentIds(query.grup).filter(id=>!scopeBranch||groupMap.get(id)?.branch_id===scopeBranch);
  const scope=new URLSearchParams();
  if(scopeBranch)scope.set("sube",scopeBranch);
  if(isLessonDate(requestedDate))scope.set("tarih",requestedDate);
  if(query.oturum)scope.set("oturum",query.oturum);
  if(query.yoklama==="gelen")scope.set("yoklama","gelen");
  const planHref="/operasyon-plani?kapsam=gruplar&"+scope;
  if(scopeGroups.length)scope.set("grup",scopeGroups.join(","));
  if(query.sekme)scope.set("sekme",query.sekme);
  const selectedMode = selectedStudentIds.length > 0;

  return (
    <main className="lessonOpsPage" style={{ minHeight: "100vh", padding: "24px", background: "#f4f7fb" }}>
      {["owner","admin","branch_manager"].includes(profile.role) && (
        <Link href={"/telafi-yonetimi?"+scope} style={{display:"flex",alignItems:"center",gap:14,maxWidth:1140,margin:"0 auto 16px",padding:"16px 18px",borderRadius:16,background:"#0e55b5",color:"white",textDecoration:"none",boxSizing:"border-box"}}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" style={{flexShrink:0}} aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18m-13 5 3 3 5-5"/></svg>
          <span><strong style={{fontSize:19}}>Telafi Merkezi</strong><span style={{display:"block",marginTop:4,fontSize:14,color:"#ecf5ff"}}>Bekleyen haklar ve toplu tarih değişikliği</span></span>
        </Link>
      )}
      <nav style={{display:"flex",flexWrap:"wrap",gap:16,maxWidth:1140,margin:"0 auto 16px"}}><Link href="/">Ana Sayfa</Link><Link href={planHref}>← Operasyon Planı</Link><Link href="/yoklama">Yoklama</Link><Link href="/ogrenciler">Öğrenci Merkezi</Link></nav>
      <details style={{maxWidth:1140,margin:"0 auto 16px"}}><summary style={{cursor:"pointer",padding:14}}>Bugünkü telafi hatırlatmaları</summary><MakeupReminders branchId={scopeBranch} groupIds={scopeGroups.length?scopeGroups:undefined} /></details>
      <OperationSelectionCookieGuard selectedMode={selectedMode} />
      <Link href="/ders-operasyonlari/gecmis" style={{display:"block",maxWidth:1140,margin:"0 auto 18px",padding:18,borderRadius:16,background:"#eaf3ff",border:"1px solid #bcd6f6",color:"#125db1",fontWeight:800,textDecoration:"none"}}>İşlem Geçmişi / Sonuçlar →<small style={{display:"block",marginTop:6,fontWeight:400}}>Önceki iptal, telafi, atlanan kursiyer ve mesaj durumlarını işlemi tekrarlamadan görüntüleyin.</small></Link>
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        {selectedMode ? (
          <section className="lessonOpsSelectionBanner">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
              <div>
                <strong style={{ display: "block", fontSize: 16 }}>{selectedStudentIds.length} seçili kursiyer operasyon merkezine aktarıldı</strong>
                <span style={{ fontSize: 12, color: "#657a93" }}>İşlem uygulandığında yalnız bu seçili kursiyerler hedeflenir.</span>
              </div>
              <span style={{ fontSize: 12, fontWeight: 800, color: selectedGroupIds.length > 1 ? "#a04a00" : "#17643c" }}>
                {selectedGroupIds.length === 1 ? `Grup: ${selectedGroupNames[0] || "—"}` : `${selectedGroupIds.length} farklı grup seçili`}
              </span>
            </div>
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {(selectedStudentsResult.data || []).slice(0, 20).map((student: any) => (
                <span key={student.id} style={{ padding: "6px 9px", borderRadius: 999, background: "#fff", border: "1px solid #d3e3f6", fontSize: 12, fontWeight: 700 }}>
                  {student.first_name} {student.last_name}
                </span>
              ))}
              {selectedStudentIds.length > 20 ? <span style={{ padding: "6px 9px", fontSize: 12 }}>+{selectedStudentIds.length - 20} kişi</span> : null}
            </div>
          </section>
        ) : null}

        <LessonOperationsClient
          key={initialCancellation ? `${initialCancellation.date}:${query.seans}` : scope.toString()||"manual"}
          initialCancellation={initialCancellation||(!selectedMode&&scopeBranch&&branchesResult.data?.some(b=>b.id===scopeBranch)?{date:isLessonDate(requestedDate)?requestedDate:"",branchId:scopeBranch,scopeGroups,schedules:{}}:undefined)}
          branches={branchesResult.data || []}
          groups={groupsResult.data || []}
          schedules={activeSchedules}
          memberCounts={memberCounts}
          participation={{
            students: (activeStudentsResult.data || []).map(s => ({id:s.id, name:[s.first_name,s.last_name].filter(Boolean).join(" ")})),
            memberships: (membershipsResult.data || []).filter(row => activeStudentIds.has(row.student_id) && (!requestedStudentIds.length || requestedStudentIds.includes(row.student_id))),
            enrollments: enrollmentsResult.data || [],
            plans: plansResult.data || [],
          }}
        />
        {initialBranchId && initialGroupId ? (
          <OperationSelectionHydrator branchId={initialBranchId} groupId={initialGroupId} />
        ) : null}
      </div>
    </main>
  );
}
