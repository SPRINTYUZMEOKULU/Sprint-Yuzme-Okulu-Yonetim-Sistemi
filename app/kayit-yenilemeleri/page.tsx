import PassiveQueue from "./passive-queue";
import { requiresStartConfirmation } from "@/lib/students/start-status";
import { GET as dashboard } from "@/app/api/dashboard/live/route";
import { sprintAgeLabel } from "@/lib/sprint-age";
import Link from "next/link";
import "@/app/components/secondary-pages.css";
import { loadLessonRightsContext, rightsForEnrollment } from "@/lib/students/lesson-rights-context";
import { redirect } from "next/navigation";
import UstGezinme from "@/app/components/UstGezinme";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import RenewalStatusCenterClient, { type CenterItem, type RenewalApproval, type RenewalHistory } from "./renewal-status-center-client";
import DecisionCompletionSummary from "./decision-completion-summary";
import { enrollmentDateEnded, RENEWAL_WARNING_DAYS } from "@/lib/enrollment/dates";

export const dynamic = "force-dynamic";

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
}
function isoDateInIstanbul(date=new Date()){
  return new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
}
function addDays(value:string,days:number){const d=new Date(`${value}T12:00:00+03:00`);d.setDate(d.getDate()+days);return isoDateInIstanbul(d)}

function Unavailable({ reason }: { reason: string }) {
  console.error("[kayit-yenilemeleri]", reason);
  return <main className="sprintSub">
    <header className="sprintSubHead">
      <Link href="/">← Yönetim paneli</Link>
      <h1>Kayıt Yenileme</h1>
      <p>Güncel bilgileri doğrulayana kadar yenileme işlemleri kapalı.</p>
    </header>
    <section role="alert"><strong>{reason}</strong><p>Eski bilgilerle işlem yapmamak için sayfayı yeniden yükleyin.</p>
    <a href="/kayit-yenilemeleri">Yeniden dene →</a></section>
  </main>;
}

export default async function RenewalOperationsPage({searchParams}:{searchParams:Promise<{filter?:string}>}){
  const profile=await requireProfile(["owner","admin","branch_manager","registration_staff","accounting"]);
  if(!profile.organization_id) redirect("/");
  if((await searchParams).filter==="ending-today"){
    const response=await dashboard();
    const data=response.ok?await response.json():null;
    const people:{studentId:string;name:string}[]=data?.registrationFollowups?.endingToday;
    if(!Array.isArray(people)||data.date!==isoDateInIstanbul())return <Unavailable reason="Bugünkü bitişler doğrulanamadı."/>;
    return <><UstGezinme/><main className="sprintSub" style={{maxWidth:780,margin:"auto",padding:16}}>
      <h1>Bugün bitişi planlananlar · {people.length}</h1>
      <p>Yenilemeden önce telafileri ve kalan ders haklarını kontrol edin.</p>
      {people.map(p=><Link key={p.studentId} href={"/ogrenciler/"+p.studentId+"?bulkRenewal=1"} style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",gap:10,padding:16,marginBottom:10,borderRadius:14,background:"white",color:"#15396c",border:"1px solid #d6e2f5"}}><strong>{p.name}</strong> Yenilemeyi aç →</Link>)}
      <Link href="/kayit-yenilemeleri">Tüm yenilemeler →</Link>
    </main></>;
  }
  const organizationId=profile.organization_id;
  const supabase=await createClient();
  const { error: syncError } = await supabase.rpc("sync_scheduled_used_lessons", { p_organization_id: organizationId });
  if (syncError) return <Unavailable reason="Ders sayıları eşitlenemedi."/>;

  const [studentsRes,branchesRes,groupsRes,membershipsRes,enrollmentsRes,statusRequestsRes,activityResult,approvalResult]=await Promise.all([
    supabase.from("students").select("id,first_name,last_name,student_number,birth_date,status,branch_id,is_deleted").eq("organization_id",organizationId).eq("is_deleted",false).in("status",["active","passive"]),
    supabase.from("branches").select("id,name").eq("organization_id",organizationId),
    supabase.from("training_groups").select("id,name").eq("organization_id",organizationId),
    supabase.from("student_group_memberships").select("student_id,group_id,started_at,is_active").eq("organization_id",organizationId).eq("is_active",true).order("started_at",{ascending:false}),
    supabase.from("student_enrollments").select("id,student_id,group_id,total_lessons,used_lessons,start_date,planned_end_date,status,created_at,start_confirmation_required,actual_started_at").eq("organization_id",organizationId).order("created_at",{ascending:false}),
    supabase.from("student_status_change_requests").select("student_id,status,request_type,reason,description,created_at,reviewed_at").eq("organization_id",organizationId).order("created_at",{ascending:false}),
    supabase.from("student_activity_logs").select("id,student_id,title,description,new_value,performed_at").eq("organization_id",organizationId).eq("activity_type","registration_renewed").order("performed_at",{ascending:false}).limit(250),
    supabase.from("approval_requests").select("id,student_id,status,new_values,metadata,requested_at,created_at,reviewed_at").eq("organization_id",organizationId).eq("request_type","registration_custom_lesson_count").order("created_at",{ascending:false}).limit(250),
  ]);

  const dataError=studentsRes.error||branchesRes.error||groupsRes.error||membershipsRes.error||enrollmentsRes.error||statusRequestsRes.error||activityResult.error||approvalResult.error;
  if(dataError) return <Unavailable reason="Kayıt bilgileri alınamadı."/>;
  const branches=new Map(((branchesRes.data||[]) as any[]).map(x=>[x.id,x.name]));
  const groups=new Map(((groupsRes.data||[]) as any[]).map(x=>[x.id,x.name]));
  const memberships=new Map<string,any>();
  for(const row of (membershipsRes.data||[]) as any[]){if(!memberships.has(row.student_id))memberships.set(row.student_id,row)}
  const enrollments=new Map<string,any>();
  for(const row of (enrollmentsRes.data||[]) as any[]){const current=enrollments.get(row.student_id);if(!current||(row.status==="active"&&current.status!=="active"))enrollments.set(row.student_id,row)}
  const scheduledIds=new Set((enrollmentsRes.data||[]).filter((row:any)=>row.status==="scheduled").map((row:any)=>row.student_id));
  const latestStatusRequest=new Map<string,any>();
  for(const row of (statusRequestsRes.data||[]) as any[]){if(!latestStatusRequest.has(row.student_id))latestStatusRequest.set(row.student_id,row)}
  const lastRenewed=new Map<string,string>();
  for(const row of (activityResult.data||[]) as any[]){if(row.student_id&&!lastRenewed.has(row.student_id)&&row.performed_at)lastRenewed.set(row.student_id,row.performed_at)}

  const today=isoDateInIstanbul();
  const soonDate=addDays(today,RENEWAL_WARNING_DAYS);
  const rightsContext=await loadLessonRightsContext(supabase,organizationId,(studentsRes.data||[]).map(student=>student.id)).catch(() => null);
  if (!rightsContext) return <Unavailable reason="Ders hakları alınamadı."/>;
  const items:CenterItem[]=((studentsRes.data||[]) as any[]).map((student):CenterItem=>{
    const enrollment=enrollments.get(student.id);
    const total=Number(enrollment?.total_lessons||0);
    const rights=rightsForEnrollment(rightsContext,enrollment);
    const used=rights.used;
    const compensation=rights.compensation;
    const remaining=rights.total;
    const endDate=rights.endDate;
    const membership=memberships.get(student.id);
    const statusRequest=latestStatusRequest.get(student.id);
    const endedByRights=student.status==="active"&&total>0&&remaining<=0;
    const endedByDate=student.status==="active"&&compensation<=0&&enrollmentDateEnded(endDate,today);
    const endingSoon=student.status==="active"&&!endedByRights&&!endedByDate&&((total>0&&remaining<=3)||Boolean(endDate&&endDate<=soonDate));
    const awaitingStart=requiresStartConfirmation(enrollment,today)||scheduledIds.has(student.id);
    const category:CenterItem["category"]=student.status==="passive"?"passive":awaitingStart?"active":endedByRights||endedByDate?"action":endingSoon?"soon":"active";
    const status:CenterItem["status"]=student.status==="passive"?"passive":"active";
    const reason=student.status==="passive"?"Pasif öğrenci":awaitingStart?"Yeni dönem hazır · START onayı bekleniyor":endedByRights?"Ders hakkı tamamlandı":endedByDate?"Kayıt dönemi sona erdi":endingSoon?"Kayıt yenilemesi yaklaşıyor":"Aktif kayıt";
    return {
      id:student.id,ageText:sprintAgeLabel(student.birth_date),studentNumber:student.student_number||null,name:`${student.first_name||""} ${student.last_name||""}`.trim()||"Kursiyer",status,
      branchName:student.branch_id?branches.get(student.branch_id)||null:null,groupName:membership?.group_id?groups.get(membership.group_id)||null:null,normalLeft:rights.normal,makeupLeft:compensation,makeupUsed:enrollment?.id?rightsContext.compensations.filter(row=>row.student_id===student.id&&row.enrollment_id===enrollment.id&&row.status==="completed").length:0,totalLessons:total,usedLessons:used,remainingLessons:remaining,startDate:enrollment?.start_date||null,plannedEndDate:endDate,reason,category,
      passiveRequestPending:statusRequest?.request_type==="deactivate"&&statusRequest?.status==="pending",passiveReason:student.status==="passive"?(statusRequest?.reason||null):null,passiveAt:student.status==="passive"?(statusRequest?.reviewed_at||statusRequest?.created_at||null):null,lastRenewedAt:lastRenewed.get(student.id)||null,
    };
  }).sort((a,b)=>{
    const rank=(x:CenterItem)=>x.category==="action"?0:x.category==="soon"?1:x.category==="passive"?2:3;
    return rank(a)-rank(b)||String(a.plannedEndDate||"9999-12-31").localeCompare(String(b.plannedEndDate||"9999-12-31"))||a.name.localeCompare(b.name,"tr");
  });

  const studentMap=new Map(((studentsRes.data||[]) as any[]).map(x=>[x.id,`${x.first_name||""} ${x.last_name||""}`.trim()||"Öğrenci"]));
  const history:RenewalHistory[]=((activityResult.data||[]) as any[]).map(row=>{const next=asObject(row.new_value);return {id:row.id,studentId:row.student_id||null,studentName:studentMap.get(row.student_id)||"Öğrenci",lessonCount:Number(next.lesson_count||next.total_lessons||0)||null,performedAt:row.performed_at||null,description:row.description||row.title||null}});

  const approvals:RenewalApproval[]=((approvalResult.data||[]) as any[]).flatMap((row):RenewalApproval[]=>{
    const metadata=asObject(row.metadata);if(metadata.source!=="student_renewal_center")return[];
    const isOpen=row.status==="pending"||(row.status==="approved"&&!metadata.consumed_at);if(!isOpen)return[];
    const next=asObject(row.new_values);
    const status:RenewalApproval["status"]=row.status==="approved"?"approved":"pending";
    return [{id:row.id,studentId:row.student_id||null,studentName:studentMap.get(row.student_id)||"Öğrenci",status,lessonCount:Number(next.total_lessons||0)||null,requestedAt:row.requested_at||row.created_at||null,reviewedAt:row.reviewed_at||null}];
  });

  return <><UstGezinme/><PassiveQueue org={profile.organization_id} actor={profile.id}/><DecisionCompletionSummary items={items} history={history} approvals={approvals}/><RenewalStatusCenterClient items={items} history={history} approvals={approvals} canApprove={["owner","admin"].includes(profile.role)}/></>;
}
