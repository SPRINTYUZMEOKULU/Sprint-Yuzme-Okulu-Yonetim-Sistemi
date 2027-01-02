import StudentFinanceCenter from "@/app/ogrenciler/[id]/student-finance-center";
import "@/app/ogrenciler/[id]/student-finance-center.css";
import { loadConfirmations } from "@/lib/registrations/confirmation";
import PanelBackButton from "@/app/components/panel-back-button";

import Link from "next/link";
import { REGISTRATION_MESSAGE_KEYS, confirmedRegistrationMessage as findConfirmedRegistrationMessage } from "@/lib/registrations/registration-messages";
import { CONTACT_LABELS, TRIAL_STATUS, contactNeedsFollowUp } from "@/lib/registrations/follow-up";
import CandidateFollowUp from "@/app/deneme-dersleri/candidate-follow-up";

import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";
import RegistrationWizard from "./registration-wizard";
import LegacyTransferControls from "./legacy-transfer-controls";
import "./registration-completion.css";

export const dynamic = "force-dynamic";

function ageFromBirthDate(value?: string | null) {
  if (!value) return null;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return null;
  const now = new Date();
  let age = now.getFullYear() - year;
  const beforeBirthday = now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

export default async function RegistrationCompletionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>>; }) {
  const profile = await requireProfile(["owner", "admin", "branch_manager", "registration_staff"]);
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const [{ data: student, error: studentError }, { data: branches }, { data: rawGroups }, { data: schedules }, { data: packages }, { data: coaches }, { data: templateRow }, { data: consent }, { data: draft }, { data: activeEnrollment }, { data: payments }, { data: notes }] = await Promise.all([
    supabase.from("students").select("id,student_number,first_name,last_name,phone,email,guardian_name,guardian_phone,guardian_email,branch_id,preferred_group_id,preferred_package_id,preferred_days,preferred_time,swimming_level,status,registration_note,birth_date,created_at").eq("id", id).eq("organization_id", profile.organization_id).maybeSingle(),
    supabase.from("branches").select("id,name,location_url,contact_phone,material_list").eq("organization_id", profile.organization_id).eq("is_active", true).order("name"),
    supabase.from("training_groups").select("id,name,branch_id,course_type,primary_coach_id").eq("organization_id", profile.organization_id).eq("is_active", true).order("name"),
    supabase.from("lesson_schedules").select("group_id,weekday,start_time,end_time").eq("organization_id", profile.organization_id).eq("is_active", true).order("weekday"),
    supabase.from("course_packages").select("id,name,lesson_count,price,course_type").eq("organization_id", profile.organization_id).eq("is_active", true).order("lesson_count"),
    supabase.from("profiles").select("id,full_name").eq("organization_id", profile.organization_id).eq("role", "coach").eq("is_active", true).order("full_name"),
    supabase.from("message_templates").select("body").eq("organization_id", profile.organization_id).eq("template_key", "registration_completed").eq("is_active", true).maybeSingle(),
    supabase.from("registration_consents").select("student_id,registration_for,health_declaration,health_note,rules_accepted,whatsapp_permission,contact_request,rules_version,form_version,accepted_at,form_snapshot").eq("organization_id", profile.organization_id).eq("student_id", id).order("accepted_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("registration_completion_checklists").select("student_id,enrollment_id,payment_received,health_declaration_received,rules_accepted,message_prepared,message_sent,location_sent,swim_cap_delivered,receipt_created,draft_data,draft_saved_at,payment_due_date,payment_due_date_manual,payment_note,message_draft,updated_at").eq("organization_id", profile.organization_id).eq("student_id", id).maybeSingle(),
    supabase.from("student_enrollments").select("id,student_id,package_id,group_id,start_date,planned_end_date,lesson_weekdays,total_lessons,used_lessons,payment_due_date,status,created_at").eq("organization_id", profile.organization_id).eq("student_id", id).eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("student_payments").select("id,student_id,enrollment_id,amount,currency,payment_method,payment_status,description,received_at,cash_handover_status,cancelled_at").eq("organization_id", profile.organization_id).eq("student_id", id).order("received_at", { ascending: false }),
    supabase.from("student_activity_logs").select("id,student_id,activity_type,title,description,performed_at,reminder_at,reminder_completed,reminder_completed_at,performed_by").eq("organization_id", profile.organization_id).eq("student_id", id).eq("activity_type", "registration_note").order("performed_at", { ascending: false }).limit(50),
  ]);
  if (!student) {
    return <main style={{maxWidth:560,margin:"32px auto",padding:24,background:"white",borderRadius:18}}>
      <h1 style={{fontSize:22}}>{studentError ? "Öğrenci bilgileri yüklenemedi" : "Bu kayıt artık erişilebilir değil"}</h1>
      <p>{studentError ? "Bağlantıyı kontrol edip sayfayı yenileyin." : "Kayıt kaldırılmış olabilir veya erişim yetkiniz değişmiş olabilir. Güncel dosyayı öğrenci merkezinden arayın."}</p>
      <Link href="/ogrenciler">Öğrenci merkezine dön</Link>
    </main>;
  }
  const {data: accepted, error: priceReadError} = await supabase.from("registration_consents")
    .select("form_snapshot").eq("organization_id",profile.organization_id).eq("student_id",id)
    .eq("rules_accepted",true).not("form_snapshot->course->>package_id","is",null)
    .order("accepted_at",{ascending:false}).order("created_at",{ascending:false}).limit(1).maybeSingle();
  if (priceReadError) throw new Error("Onaylanan ücret doğrulanamadı.");
  const quote = (accepted?.form_snapshot as {course?:{package_id?:string;package_price?:number}} | null)?.course;
  const fixedId = activeEnrollment?.package_id || (student.status==="pre_registration" ? quote?.package_id : null);
  const {data: fixed} = fixedId ? await supabase.from("course_packages")
    .select("id,name,lesson_count,price,course_type").eq("organization_id",profile.organization_id).eq("id",fixedId).maybeSingle() : {data:null};
  if (fixedId && (!fixed || (!activeEnrollment && Number(fixed.price)!==Number(quote?.package_price)))) throw new Error("Onaylanan paket doğrulanamadı.");
  const locked = !activeEnrollment && fixed && student.status==="pre_registration";
  const offered = fixed ? (locked ? [fixed] : [fixed,...(packages||[]).filter(item=>item.id!==fixed.id)]) : packages || [];
  const {data:registrationMessages}=await supabase.from("message_logs")
    .select("template_key,status,sent_at,metadata,message_body,recipient").eq("organization_id",profile.organization_id).eq("student_id",id)
    .in("template_key",REGISTRATION_MESSAGE_KEYS).eq("status","sent").order("sent_at",{ascending:false}).limit(20);
  const lastMessage=findConfirmedRegistrationMessage(registrationMessages || [],id);
  const phoneKey=(value:unknown)=>String(value || "").replace(/\D/g,"").slice(-10);
  const phone=phoneKey(student.guardian_phone || student.phone);
  const confirmedRegistrationMessage=phone.length===10 && phoneKey(lastMessage?.recipient)===phone ? lastMessage : null;
  const confirmedMessageAt=confirmedRegistrationMessage?.sent_at || null;

  const {data: followUps, error: followUpError} = await supabase.from("student_activity_logs").select("activity_type,new_value,performed_at").eq("organization_id",profile.organization_id).eq("student_id",id).in("activity_type",["contact_request_resolved","trial_lesson"]).order("performed_at",{ascending:false}).limit(100);

  const trial = (followUps || []).find(row=>row.activity_type === "trial_lesson")?.new_value || null;
  const groups = (rawGroups || []).map((group) => ({ ...group, schedules: (schedules || []).filter((item) => item.group_id === group.id) }));
  const confirmations = activeEnrollment && profile.organization_id ? await loadConfirmations(supabase,profile.organization_id,[id]) : {};
  const missingElectronicConsent = !consent?.rules_accepted || !consent?.health_declaration;
  const canManagerConfirm = profile.role === "owner" || profile.role === "admin";
  const attendanceHref = activeEnrollment?.group_id && query.scheduleId && query.date ? `/yoklama?groupId=${encodeURIComponent(activeEnrollment.group_id)}&scheduleId=${encodeURIComponent(query.scheduleId)}&date=${encodeURIComponent(query.date)}` : "/yoklama";
  const studentAge = ageFromBirthDate(student.birth_date);
  const completed = query.completed==="1" && !query.error && student.status==="active" && Boolean(activeEnrollment);
  const snapshot = consent?.form_snapshot as {student?:{phone?:string};guardian?:{phone?:string;full_name?:string};contact_request?:string} | null;
  const request = consent?.contact_request || snapshot?.contact_request;
  const preference = request==="ready_to_start" ? "Kayıt sonrası başlamak istiyor" : request ? CONTACT_LABELS[request] || request : "Belirtilmedi";
  const contactRows = [
    {role:"Veli",name:student.guardian_name || snapshot?.guardian?.full_name,number:student.guardian_phone || snapshot?.guardian?.phone},
    {role:"Öğrenci",name:"",number:student.phone || snapshot?.student?.phone}
  ].flatMap(row=>{
    const digits=String(row.number || "").replace(/\D/g,"");
    if(!digits)return [];
    const local=digits.replace(/^(?:0090|90|0)(?=\d{10}$)/,"");
    return [{...row,local,display:local.length===10 ? "0"+local.replace(/(\d{3})(\d{3})(\d{2})(\d{2})/,"$1 $2 $3 $4") : String(row.number)}];
  });
  const shared=contactRows.length===2 && contactRows[0].local===contactRows[1].local;
  return <main className="completionPage" data-note-saved={query.note_saved === "1" ? "true" : "false"}>
    <header className="completionHeader"><div className="headerIdentity"><h1>Kesin Kayıt Merkezi</h1>
      <div className="regPerson"><b aria-hidden="true">{[student.first_name,student.last_name].map(v=>v?.trim()?.[0]).join("").toLocaleUpperCase("tr-TR")}</b>
      <div><strong>{student.first_name} {student.last_name}</strong><p>{student.student_number || "Ön kayıt"}{studentAge !== null && ` · ${studentAge} yaş`}</p></div></div></div>
      <details className="flowShortcuts"><summary>Kısayollar</summary><div className="headerLinks"><PanelBackButton className="completionBack"/>{query.arrival === "1" ? <Link href={attendanceHref}>✓ Öğrenci Geldi · Yoklama</Link> : null}{student.status==="active" ? <Link href={`/ogrenciler/${student.id}?portal=1&from=registration`}>Veli hesabı ve şifre bağlantısı</Link> : <span>Veli hesabı kesin kayıttan sonra açılır.</span>}<Link href={`/ogrenciler/${student.id}?from=registration`}>Öğrenci Dosyasını Aç</Link><Link href="/">Ana Sayfa</Link><a href="#original-registration">Ön kaydı gör</a><Link href="/on-kayitlar">Ön Kayıtlara Dön</Link></div></details></header>
    {completed && <div className="successBanner" role="status">Kayıt onaylandı. WhatsApp gönderimini aşağıdan tamamlayabilirsiniz.</div>}
    {query.note_saved === "1" ? <style>{`.completionPage[data-note-saved="true"] .notesCard .noteComposer::after{content:"✓ Notunuz kaydedildi.";display:flex;align-items:center;min-height:42px;padding:0 14px;border:1px solid #bfe5cf;border-radius:12px;background:#edf9f2;color:#167442;font-size:13px;font-weight:900;box-sizing:border-box}.completionPage[data-note-saved="true"] .notesCard{scroll-margin-top:112px}@media(max-width:720px){.completionPage[data-note-saved="true"] .notesCard .noteComposer::after{width:100%;justify-content:center}}`}</style> : null}
    {query.arrival === "1" ? <div className="successBanner">İlk ders karşılama akışı açık. Kayıt mesajını WhatsApp’tan gönderebilir, portal şifresini hazırlayabilir ve öğrenciyi yoklamada “Geldi” olarak işleyebilirsiniz.</div> : null}
    {query.error ? <div className="errorBanner">{query.error}</div> : null}
    {query.saved ? <div className="successBanner">Taslak bilgiler kaydedildi.</div> : null}
    {query.legacy_manager_confirmed ? <div className="successBanner">Yönetici teyidi kaydedildi. Aktarım kontrolleri yönetici onayıyla tamamlandı.</div> : null}
    {query.legacy_compensation_added ? <div className="successBanner">{query.legacy_compensation_added} adet aktarım telafisi öğrenciye eklendi.</div> : null}
    {query.follow_up_saved === "1" ? <div className="successBanner" role="status">Takip işlemi kaydedildi.</div> : null}
    {followUpError ? <div className="successBanner" role="status">İletişim takip bilgileri yüklenemedi. Kayıt işlemine devam edebilirsiniz.</div> : null}
    <section className="regContact" aria-label="İletişim ve ön kayıt">
      {(shared ? contactRows.slice(0,1) : contactRows).map(row=><div className="regTel" key={row.role}>
        <div><small>{shared?"Veli ve öğrenci":row.role}{row.name ? " · "+row.name : ""}</small>
          <strong>{row.display}</strong></div>
        {row.local.length===10 && <a href={"tel:+90"+row.local} aria-label={row.display+" numarasını ara"}>Ara</a>}
      </div>)}
      {!contactRows.length && <strong>Telefon bilgisi yok</strong>}
      <div className="regPreference"><div><small>İletişim talebi</small><strong>{preference}</strong></div>
        <a href="#original-registration">Ön kaydı gör</a></div>
      {student.status==="pre_registration" || contactNeedsFollowUp(request) ? <CandidateFollowUp canManageTrial={student.status === "pre_registration" && !followUpError} studentId={id} consent={consent ? {...consent,contact_request:request} : null} contacts={(followUps || []).filter(row=>row.activity_type === "contact_request_resolved")} trial={trial} groups={groups}/> : null}
      {student.status!=="pre_registration" && trial?.status && <p>Deneme dersi · {TRIAL_STATUS[trial.status] || trial.status} · {trial.group_name}</p>}
    </section>
    {student.status==="active" && activeEnrollment && <StudentFinanceCenter key={id} studentId={id}/>}
    <RegistrationWizard completed={completed} confirmedMessageBody={confirmedRegistrationMessage?.message_body} confirmedMessageAt={confirmedMessageAt} student={locked ? {...student,preferred_package_id:fixed?.id} : student} branches={branches || []} groups={groups} packages={offered} coaches={coaches || []} key={(activeEnrollment?.id || id)+(completed?"-completed":"")} template={confirmations[id] || ""} consent={consent || null} draft={locked && draft ? {...draft,draft_data:{...(draft.draft_data || {}),package_id:fixed?.id}} : draft || null} activeEnrollment={activeEnrollment || null} payments={payments || []} notes={notes || []} />
    <LegacyTransferControls studentId={student.id} visible={missingElectronicConsent} canManagerConfirm={canManagerConfirm} />
  </main>;
}
