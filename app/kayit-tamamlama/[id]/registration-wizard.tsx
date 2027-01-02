"use client";

import { syncRegistrationReceipt } from "@/app/veliler/registration-access";
import { poolPage } from "@/lib/registrations/directions";
import { openConfirmation, shareCard } from "@/lib/registrations/open-confirmation";
import { confirmPortalSetupSent } from "@/app/veliler/portal-credential-actions";
import { packageMatchesCourse } from "@/lib/registrations/course-type";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/dates/display";

import { SnapshotView } from "@/app/on-kayitlar/pre-registration-center";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useFormStatus } from "react-dom";

import {
  addRegistrationNote,
  completeRegistration,
  requestCustomLessonCountApproval,
  saveRegistrationDraft,
} from "./actions";

/*
 * ============================================================
 * TİPLER
 * ============================================================
 */

type Branch = {
  id: string;
  name: string;
  location_url: string | null;
  contact_phone: string | null;
  material_list: string | null;
};

type Group = {
  id: string;
  name: string;
  branch_id: string;
  course_type: string;
  primary_coach_id: string | null;

  schedules: Array<{
    weekday: number;
    start_time: string;
    end_time: string;
  }>;
};

type Package = {
  id: string;
  name: string;
  lesson_count: number;
  price: number;
  course_type?: string | null;
};

type Coach = {
  id: string;
  full_name: string | null;
};

type Student = {
  id: string;

  student_number?: string | null;

  first_name: string;
  last_name: string;

  phone?: string | null;
  email?: string | null;

  guardian_name: string | null;
  guardian_phone: string | null;
  guardian_email?: string | null;

  branch_id?: string | null;

  preferred_group_id?: string | null;

  preferred_package_id?: string | null;

  preferred_days?: string | null;

  preferred_time?: string | null;

  swimming_level?: string | null;

  status?: string | null;

  registration_note?: string | null;

  birth_date?: string | null;

  created_at?: string | null;
};

type Consent = {
  student_id: string;

  registration_for?: string | null;

  health_declaration?: boolean | null;

  health_note?: string | null;

  rules_accepted?: boolean | null;

  whatsapp_permission?: boolean | null;

  contact_request?: string | null;

  rules_version?: string | null;

  form_version?: string | null;

  accepted_at?: string | null;

  form_snapshot?: unknown;
} | null;

type Draft = {
  student_id: string;

  enrollment_id?: string | null;

  payment_received?: boolean | null;

  health_declaration_received?: boolean | null;

  rules_accepted?: boolean | null;

  message_prepared?: boolean | null;

  message_sent?: boolean | null;

  location_sent?: boolean | null;

  swim_cap_delivered?: boolean | null;

  receipt_created?: boolean | null;

  draft_data?: Record<string, unknown> | null;

  draft_saved_at?: string | null;

  payment_due_date?: string | null;

  payment_due_date_manual?: boolean | null;

  payment_note?: string | null;

  message_draft?: string | null;

  updated_at?: string | null;
} | null;

type ActiveEnrollment = {
  id: string;

  student_id: string;

  package_id?: string | null;

  group_id?: string | null;

  start_date?: string | null;

  planned_end_date?: string | null;

  lesson_weekdays?: number[] | null;

  total_lessons?: number | null;

  used_lessons?: number | null;

  payment_due_date?: string | null;

  status?: string | null;

  created_at?: string | null;
} | null;

type Payment = {
  id: string;

  student_id: string;

  enrollment_id: string | null;

  amount: number;

  currency?: string | null;

  payment_method?: string | null;

  payment_status?: string | null;

  description?: string | null;

  received_at?: string | null;

  cash_handover_status?: string | null;

  cancelled_at?: string | null;
};

type Note = {
  id: string;

  student_id: string;

  activity_type: string;

  title?: string | null;

  description?: string | null;

  performed_at?: string | null;

  reminder_at?: string | null;

  reminder_completed?: boolean | null;

  reminder_completed_at?: string | null;

  performed_by?: string | null;
};

type Props = {
  completed?: boolean;
  confirmedMessageAt?: string | null;
  confirmedMessageBody?: string | null;
  student: Student;

  branches: Branch[];

  groups: Group[];

  packages: Package[];

  coaches: Coach[];

  template: string;

  consent: Consent;

  draft: Draft;

  activeEnrollment: ActiveEnrollment;

  payments: Payment[];

  notes: Note[];
};

/*
 * ============================================================
 * SABİTLER
 * ============================================================
 */

const dayNames: Record<
  number,
  string
> = {
  0: "Pazar",

  1: "Pazartesi",

  2: "Salı",

  3: "Çarşamba",

  4: "Perşembe",

  5: "Cuma",

  6: "Cumartesi",
};

/*
 * Şubenin özel konumu yoksa
 * ana iletişim sayfamız kullanılacak.
 */

const communicationFallback =
  "https://sprintyuzmekursu.com/iletisim/";

/*
 * ============================================================
 * FORMATLAMA
 * ============================================================
 */

function formatDate(
  value?: string | null
) {
  if (!value) {
    return "—";
  }

  const raw =
    value.includes("T")
      ? value
      : `${value}T12:00:00`;

  const date =
    new Date(raw);

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "—";
  }

  return formatDisplayDate(date);
}

function formatNumericDate(value?: string | null) {
  if (!value) return "—";

  const date = new Date(value.includes("T") ? value : `${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "—";

  return formatDisplayDate(date);
}

function formatDateTime(
  value?: string | null
) {
  if (!value) {
    return "—";
  }

  const date =
    new Date(value);

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "—";
  }

  return formatDisplayDateTime(date);
}

function money(
  value: number
) {
  return new Intl.NumberFormat(
    "tr-TR",
    {
      style:
        "currency",

      currency:
        "TRY",

      maximumFractionDigits:
        0,
    }
  ).format(
    Number(
      value || 0
    )
  );
}

/*
 * ============================================================
 * BİTİŞ TARİHİ HESABI
 * ============================================================
 */

function calculateEndDate(
  start: string,
  weekdays: number[],
  lessonCount: number
) {
  if (
    !start ||
    !weekdays.length ||
    lessonCount < 1
  ) {
    return null;
  }

  const date =
    new Date(
      `${start}T12:00:00`
    );

  let count = 0;

  let guard = 0;

  while (
    count <
      lessonCount &&
    guard < 730
  ) {
    if (
      weekdays.includes(
        date.getDay()
      )
    ) {
      count += 1;
    }

    if (
      count <
      lessonCount
    ) {
      date.setDate(
        date.getDate() + 1
      );
    }

    guard += 1;
  }

  return date
    .toISOString()
    .slice(
      0,
      10
    );
}

/*
 * ============================================================
 * MESAJ ŞABLONU
 * ============================================================
 */

function normalizeTemplateText(value: string) {
  return value
    .replace(/\\r\\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function fillTemplate(
  template: string,
  variables: Record<string, string>
) {
  const normalized = normalizeTemplateText(template);

  return Object.entries(variables).reduce(
    (result, [key, value]) =>
      result.replaceAll(`{{${key}}}`, value || "—"),
    normalized
  );
}

/*
 * ============================================================
 * WHATSAPP TELEFON FORMATLAMA
 * ============================================================
 */

function normalizeWhatsAppPhone(
  phone: string
) {
  let cleaned =
    phone.replace(
      /\D/g,
      ""
    );

  if (
    cleaned.startsWith(
      "0"
    )
  ) {
    cleaned =
      `90${cleaned.slice(
        1
      )}`;
  } else if (
    cleaned.length ===
    10
  ) {
    cleaned =
      `90${cleaned}`;
  }

  return cleaned;
}

/*
 * ============================================================
 * İKONLAR
 *
 * Emoji yerine sade SVG ikon kullanıyoruz.
 * Harici icon paketi gerektirmez.
 * ============================================================
 */

function Icon({
  name,
  size = 20,
}: {
  name:
    | "save"
    | "calendar"
    | "wallet"
    | "health"
    | "document"
    | "note"
    | "whatsapp"
    | "location"
    | "gift"
    | "check"
    | "clock"
    | "arrow";

  size?: number;
}) {
  const icons:
    Record<
      string,
      ReactNode
    > = {
    save: (
      <>
        <path d="M5 3h12l2 2v16H5V3Z" />

        <path d="M8 3v6h8V3" />

        <path d="M8 21v-7h8v7" />
      </>
    ),

    calendar: (
      <>
        <path d="M4 6h16v14H4Z" />

        <path d="M8 3v6" />

        <path d="M16 3v6" />

        <path d="M4 10h16" />
      </>
    ),

    wallet: (
      <>
        <path d="M4 7h15a2 2 0 0 1 2 2v10H4a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3h13" />

        <path d="M16 12h5v4h-5a2 2 0 0 1 0-4Z" />
      </>
    ),

    health: (
      <>
        <path d="M12 21s-8-5-8-11a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 6-6 11-6 11Z" />

        <path d="M12 11v5" />

        <path d="M9.5 13.5h5" />
      </>
    ),

    document: (
      <>
        <path d="M6 3h9l3 3v15H6Z" />

        <path d="M14 3v5h5" />

        <path d="M9 12h6" />

        <path d="M9 16h6" />
      </>
    ),

    note: (
      <>
        <path d="M5 4h14v16H5Z" />

        <path d="M8 8h8" />

        <path d="M8 12h8" />

        <path d="M8 16h5" />
      </>
    ),

    whatsapp: (
      <>
        <path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.5-4A8 8 0 1 1 20 11.5Z" />

        <path d="M9 8c1 4 3 6 7 7" />
      </>
    ),

    location: (
      <>
        <path d="M12 21s6-5.2 6-12A6 6 0 0 0 6 9c0 6.8 6 12 6 12Z" />

        <circle
          cx="12"
          cy="9"
          r="2"
        />
      </>
    ),

    gift: (
      <>
        <path d="M4 10h16v11H4Z" />

        <path d="M3 7h18v4H3Z" />

        <path d="M12 7v14" />

        <path d="M12 7c-5 0-5-5-2-5 2 0 2 3 2 5Z" />

        <path d="M12 7c5 0 5-5 2-5-2 0-2 3-2 5Z" />
      </>
    ),

    check: (
      <path d="m5 12 4 4L19 6" />
    ),

    clock: (
      <>
        <circle
          cx="12"
          cy="12"
          r="9"
        />

        <path d="M12 7v6l4 2" />
      </>
    ),

    arrow: (
      <path d="m9 18 6-6-6-6" />
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name]}
    </svg>
  );
}

function SaveDraftButton({ className = "saveDraftButton" }: { className?: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      formAction={saveRegistrationDraft}
      className={className}
      disabled={pending}
      aria-busy={pending}
    >
      <Icon name={pending ? "clock" : "save"} size={18} />
      {pending ? "Kaydediliyor…" : "Taslağı Kaydet"}
    </button>
  );
}

/*
 * ============================================================
 * COMPONENT
 * ============================================================
 */

function RegistrationFinalActions({requiresManagerApproval,customApprovalApproved,customApprovalPending,customApprovalRejected,messageSent,rulesAccepted,hasActiveEnrollment}:{requiresManagerApproval:boolean;customApprovalApproved:boolean;customApprovalPending:boolean;customApprovalRejected:boolean;messageSent:boolean;rulesAccepted:boolean;hasActiveEnrollment:boolean}) {
  const {pending}=useFormStatus();
  return <>        {pending ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              margin: "14px 0 4px",
              padding: "14px 16px",
              borderRadius: 14,
              background: "#eff6ff",
              border: "1px solid #bfdbfe",
              color: "#1e3a8a",
              fontWeight: 800,
              lineHeight: 1.5,
            }}
          >
            İşleminiz kaydediliyor. Kayıt, grup ve ders planı kontrol ediliyor.
            Lütfen bu işlem tamamlanana kadar sayfayı kapatmayın.
          </div>
        ) : null}

          <p>Taslak kaydı etkinleştirmez. Onaydan sonra kayıt mesajı hazırlanır.</p>

        <div className="finalButtons">

          <button
            type="submit"
            formAction={
              saveRegistrationDraft
            }
            className="outlineSave"
            disabled={pending}
          >

            <Icon
              name="save"
              size={18}
            />

            Taslağı Kaydet

          </button>

          <button
            type="submit"
            formAction={
              requiresManagerApproval && !customApprovalApproved
                ? requestCustomLessonCountApproval
                : completeRegistration
            }
            className="completeButton"
            aria-busy={pending}
            disabled={
              pending ||
              (requiresManagerApproval && !customApprovalApproved
                ? customApprovalPending
              : !rulesAccepted)
            }
            data-final-registration={
              !requiresManagerApproval || customApprovalApproved
                ? "true"
                : "false"
            }
          >

            <Icon
              name="check"
              size={19}
            />

            {pending
              ? "Kayıt İşleniyor..."
              : requiresManagerApproval && customApprovalPending
                ? "Yönetici Onayı Bekleniyor"
                : requiresManagerApproval && !customApprovalApproved
                  ? customApprovalRejected
                    ? "Yeniden Yönetici Onayına Gönder"
                    : "Yönetici Onayına Gönder"
              : "Kaydı Onayla ve Öğrenciye Aktar"}

          </button>

        </div>
</>;
}

export default function RegistrationWizard({
  completed=false,
  confirmedMessageAt,
  confirmedMessageBody,
  student,
  branches,
  groups,
  packages,
  coaches,
  template,
  consent,
  draft,
  activeEnrollment,
  payments,
  notes,
}: Props) {
  /*
   * ==========================================================
   * TASLAK
   * ==========================================================
   */

  const draftData =
    (
      activeEnrollment ? {...(draft?.draft_data || {}),group_id:activeEnrollment.group_id,branch_id:student.branch_id,package_id:activeEnrollment.package_id,start_date:activeEnrollment.start_date,lesson_weekdays:activeEnrollment.lesson_weekdays,total_lessons:activeEnrollment.total_lessons} : draft?.draft_data || {}
    ) as Record<
      string,
      unknown
    >;

  /*
   * ----------------------------------------------------------
   * İlk grup
   * ----------------------------------------------------------
   */

  const initialGroupId =
    String(
      draftData.group_id ||
        ""
    ) ||
    activeEnrollment?.group_id ||
    student.preferred_group_id ||
    "";

  const initialGroup =
    groups.find(
      (group) =>
        group.id ===
        initialGroupId
    );

  /*
   * ----------------------------------------------------------
   * İlk şube
   * ----------------------------------------------------------
   */

  const initialBranchId =
    String(
      draftData.branch_id ||
        ""
    ) ||
    initialGroup?.branch_id ||
    student.branch_id ||
    "";

  /*
   * ----------------------------------------------------------
   * İlk paket
   * ----------------------------------------------------------
   */

  const initialPackageId =
    String(
      draftData.package_id ||
        ""
    ) ||
    activeEnrollment?.package_id ||
    student.preferred_package_id ||
    "";

  const initialPackageCandidate =
    packages.find(
      (item) =>
        item.id ===
        initialPackageId
    );

  // Keep the stored selection visible; cross-course selections require explicit review.
  const initialPackage = initialPackageCandidate;

  const safeInitialPackageId =
    initialPackage?.id || "";

  /*
   * ----------------------------------------------------------
   * Taslak günleri
   * ----------------------------------------------------------
   */

  const draftWeekdays =
    Array.isArray(
      draftData.lesson_weekdays
    )
      ? draftData.lesson_weekdays
          .map(Number)
          .filter(
            Number.isInteger
          )
      : [];

  /*
   * ----------------------------------------------------------
   * İlk günler
   * ----------------------------------------------------------
   */

  const requestedWeekdays = Object.entries(dayNames)
    .filter(([, name]) => (student.preferred_days || "").split(/\s*[-,]\s*/).includes(name))
    .map(([day]) => Number(day))
    .filter((day) => initialGroup?.schedules?.some((schedule) => schedule.weekday === day));

  const initialWeekdays =
    draftWeekdays.length
      ? draftWeekdays

      : Array.isArray(
            activeEnrollment?.lesson_weekdays
          ) &&
          activeEnrollment
            ?.lesson_weekdays
            ?.length
        ? activeEnrollment
            .lesson_weekdays

        : requestedWeekdays.length
          ? requestedWeekdays
          : initialGroup
            ?.schedules
            ?.map(
              (item) =>
                item.weekday
            )
            .filter(
              (
                day,
                index,
                array
              ) =>
                array.indexOf(
                  day
                ) ===
                index
            )
            .sort() ||
          [];

  /*
   * ----------------------------------------------------------
   * Başlangıç
   * ----------------------------------------------------------
   */

  const priorDate=confirmedMessageBody?.match(/• Başlangıç Tarihi: \*(\d{2})\.(\d{2})\.(\d{4})\*/);
  const priorISO=priorDate ? priorDate[3]+"-"+priorDate[2]+"-"+priorDate[1] : "";
  const restoredStart=student.status==="pre_registration" && !activeEnrollment && priorISO && Number.isFinite(Date.parse(priorISO)) && new Date(priorISO).toISOString().slice(0,10)===priorISO ? priorISO : "";
  const initialStartDate =
    String(
      draftData.start_date ||
        ""
    ) ||
    activeEnrollment?.start_date || restoredStart ||
    new Date()
      .toISOString()
      .slice(
        0,
        10
      );

  /*
   * ==========================================================
   * STATE
   * ==========================================================
   */

  const [
    branchId,
    setBranchId,
  ] =
    useState(
      initialBranchId
    );

  const [
    groupId,
    setGroupId,
  ] =
    useState(
      initialGroupId
    );

  const [
    packageId,
    setPackageId,
  ] =
    useState(
      safeInitialPackageId
    );

  const [
    coachId,
    setCoachId,
  ] =
    useState(
      String(
        draftData.coach_id ||
          ""
      ) ||
        initialGroup?.primary_coach_id ||
        ""
    );

  const [
    startDate,
    setStartDate,
  ] =
    useState(
      initialStartDate
    );

  const [
    weekdays,
    setWeekdays,
  ] =
    useState<
      number[]
    >(
      initialWeekdays
    );

  const [
    lessonCount,
    setLessonCount,
  ] =
    useState(
      Math.min(
        100,
        Math.max(
          1,
          Number(
            draftData.total_lessons ||
              activeEnrollment?.total_lessons ||
              initialPackage?.lesson_count ||
              8
          )
        )
      )
    );

  /*
   * ==========================================================
   * VADE
   *
   * Normal:
   * start_date
   *
   * Manuel değişiklik:
   * payment_due_date_manual = true
   * ==========================================================
   */

  const [
    dueDateManual,
    setDueDateManual,
  ] =
    useState(
      Boolean(
        draft?.payment_due_date_manual
      )
    );

  const [
    paymentDueDate,
    setPaymentDueDate,
  ] =
    useState(
      draft?.payment_due_date ||
        activeEnrollment?.payment_due_date ||
        initialStartDate
    );

  const [
    paymentNote,
    setPaymentNote,
  ] =
    useState(
      draft?.payment_note ||
        ""
    );

  /*
   * ==========================================================
   * MESAJ
   * ==========================================================
   */

  const pendingRegistration = !activeEnrollment || student.status!=="active";
  const [message,setMessage]=useState("");
  const [copied,setCopied]=useState(false);



  const setupDispatch=useRef("");
  const [picture,setPicture]=useState<File|null>(null);
  const [nativeCard,setNativeCard]=useState(false);
  useEffect(()=>{
    if(pendingRegistration || !navigator.share || !navigator.canShare) return;
    const controller=new AbortController();
    fetch("/sprint-onay.png",{signal:controller.signal}).then(async response=>{
      if(!response.ok || !response.headers.get("content-type")?.startsWith("image/png"))return;
      const file=new File([await response.blob()],"Sprint-Onay.png",{type:"image/png"});
      if(!controller.signal.aborted && navigator.canShare({files:[file],text:"Sprint"})){
        setPicture(file);setNativeCard(true);
      }
    }).catch(()=>{});
    return ()=>controller.abort();
  },[pendingRegistration]);
  async function manualCard(withPhoto:boolean){
    const body=(message||generatedMessage).trim();
    if(whatsappOpening || messageSaving)return;
    if(!/^905\d{9}$/.test(whatsappPhone)||!body||body.length>4000||/[{}�]/.test(body)){
      setMessageSaveFeedback("Telefonu ve mesaj metnini kontrol edin.");return;
    }
    if((messageSent||confirmedMessageAt)&&!window.confirm("Önceki gönderim kaydı var. Yeniden paylaşmak istiyor musunuz?"))return;
    setWhatsappOpening(true);
    setMessageSaveFeedback("");
    try{
      let feedback="WhatsApp’ta alıcıyı ve açıklamayı kontrol edin. Gönderdikten sonra onaylayabilirsiniz.";
      if(withPhoto && nativeCard && picture){
        await navigator.share({files:[picture],text:body});
      }else if(withPhoto){
        const link=document.createElement("a");
        link.href="/sprint-onay.png";link.download="Sprint-Onay.png";
        document.body.appendChild(link);link.click();link.remove();
        try{await navigator.clipboard.writeText(body);}
        catch{throw Error("Kartı indirdikten sonra Metni kopyala seçeneğini kullanın.");}
        feedback="WhatsApp’ta fotoğrafı seçip metni açıklamaya yapıştırın.";
        
      }
      setupDispatch.current="";
      messageInteractionId.current=crypto.randomUUID();
      setMessageSent(false);setWhatsappOpened(true);
      setMessageSaveFeedback(feedback);
      if(!withPhoto || !nativeCard || !picture)window.location.assign("https://wa.me/"+whatsappPhone+(withPhoto?"":"?text="+encodeURIComponent(body)));
      await recordRegistrationMessage(false).catch(()=>setMessageSaveFeedback(feedback+" Açılış kaydı alınamadı."));
    }catch(e){
      if(e instanceof Error && e.name==="AbortError")setMessageSaveFeedback("Paylaşım iptal edildi.");
      else {if(withPhoto)setNativeCard(false);setMessageSaveFeedback(e instanceof Error?e.message:"Paylaşım açılamadı.");}
    }finally{setWhatsappOpening(false);}
  }
  const messageInteractionId = useRef<string | null>(null);
  const [confirmedInSession, setConfirmedInSession] = useState<string | null>(null);
  const [messageSaving, setMessageSaving] = useState(false);
  const [messageSaveFeedback, setMessageSaveFeedback] = useState("");
  async function recordRegistrationMessage(confirmed: boolean) {
    if (!messageInteractionId.current) messageInteractionId.current = crypto.randomUUID();
    const response = await fetch("/api/whatsapp-interactions", {
      method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},
      body:JSON.stringify({studentId:student.id,recipient:whatsappPhone,
        message:message || generatedMessage,sourcePath:`/kayit-tamamlama/${student.id}`,
        queueEvent:confirmed ? "confirmed" : "opened",interactionId:messageInteractionId.current,
        templateKey:"registration",templateTitle:"Kayıt bilgilendirmesi"}),
    });
    const result=await response.json();
    if (!response.ok || !result.ok || result.skipped) throw new Error(result.message || "Mesaj durumu kaydedilemedi. Tekrar deneyin.");
    return result;
  }
  async function confirmRegistrationMessage() {
    if (messageSaving || !whatsappOpened) return;
    setMessageSaving(true);setMessageSaveFeedback("");
    try { if(setupDispatch.current){const log=await confirmPortalSetupSent(setupDispatch.current);if(!log.ok)throw Error(log.message);setupDispatch.current="";} const result=await recordRegistrationMessage(true);setConfirmedInSession(message || generatedMessage);setMessageSent(true);setMessageSaveFeedback(result.portalNote ? "Gönderim kaydedildi. "+result.portalNote : result.portalFailed || !result.portalSaved ? "Gönderim kaydedildi. Veli paneli teslimi doğrulanamadı. Öğrenci bağlantısını kontrol edin." : "Gönderim kaydedildi. Mesaj veli paneline eklendi."); }
    catch(error) {setMessageSaveFeedback(error instanceof Error ? error.message : "Gönderim onayı kaydedilemedi.");}
    finally {setMessageSaving(false);}
  }

  useEffect(() => {
    const resume = () => { if (document.visibilityState === "visible") setWhatsappOpening(false); };
    window.addEventListener("pageshow",resume);
    document.addEventListener("visibilitychange",resume);
    return () => {
      window.removeEventListener("pageshow",resume);
      document.removeEventListener("visibilitychange",resume);
    };
  }, []);

  const initialWhatsappOpened=Boolean(template && confirmedMessageAt && template===confirmedMessageBody);
  const [rawMessageSent,setMessageSent]=useState(initialWhatsappOpened);

  const [
    whatsappOpening,
    setWhatsappOpening,
  ] = useState(false);

  const [
    whatsappOpened,
    setWhatsappOpened,
  ] = useState(initialWhatsappOpened);

  /*
   * ==========================================================
   * SAĞLIK DETAY
   * ==========================================================
   */

  const [
    healthOpen,
    setHealthOpen,
  ] =
    useState(
      Boolean(
        consent?.health_note
      )
    );

  /*
   * ==========================================================
   * SEKMELERE SCROLL
   * ==========================================================
   */

  const planRef =
    useRef<HTMLElement>(
      null
    );

  const paymentRef =
    useRef<HTMLElement>(
      null
    );

  const consentRef =
    useRef<HTMLElement>(
      null
    );

  const notesRef =
    useRef<HTMLElement>(
      null
    );

  const messageRef =
    useRef<HTMLElement>(
      null
    );

  /*
   * ==========================================================
   * SEÇİMLER
   * ==========================================================
   */

  const selectedGroup =
    groups.find(
      (group) =>
        group.id ===
        groupId
    );

  const selectedBranch =
    branches.find(
      (branch) =>
        branch.id ===
        branchId
    );

  const selectedPackage =
    packages.find(
      (item) =>
        item.id ===
        packageId
    );

  const selectedCoach =
    coaches.find(
      (coach) =>
        coach.id ===
        (
          coachId ||
          selectedGroup?.primary_coach_id ||
          ""
        )
    );

  /*
   * ==========================================================
   * YAŞ / KURS TÜRÜ UYARI KONTROLÜ
   * ==========================================================
   *
   * 14 yaş ve üzeri için yetişkin, 14 yaş altı için çocuk
   * programı önerilir. Bu yalnızca operasyonel uyarıdır;
   * yönetici/personel seçimini engellemez.
   */
  const studentAge = useMemo(() => {
    if (!student.birth_date) return null;
    const [year, month, day] = String(student.birth_date)
      .slice(0, 10)
      .split("-")
      .map(Number);
    if (!year || !month || !day) return null;

    const today = new Date();
    let age = today.getFullYear() - year;
    const birthdayPassed =
      today.getMonth() + 1 > month ||
      (today.getMonth() + 1 === month && today.getDate() >= day);

    if (!birthdayPassed) age -= 1;
    return age >= 0 && age <= 120 ? age : null;
  }, [student.birth_date]);

  const ageCourseWarning = useMemo(() => {
    if (studentAge == null || !selectedGroup?.course_type) return "";

    const courseType = selectedGroup.course_type
      .toLocaleLowerCase("tr-TR")
      .replaceAll("ı", "i");

    const isAdultCourse =
      courseType.includes("yetiskin") || courseType.includes("adult");
    const isChildCourse =
      courseType.includes("cocuk") || courseType.includes("child");

    if (studentAge >= 14 && isChildCourse) {
      return `${studentAge} yaşındaki kursiyer için yetişkin programı önerilir. Çocuk grubu seçimine devam edebilirsiniz; bu yalnızca bir uyarıdır.`;
    }

    if (studentAge < 14 && isAdultCourse) {
      return `${studentAge} yaşındaki kursiyer için çocuk programı önerilir. Yetişkin grubu seçimine devam edebilirsiniz; bu yalnızca bir uyarıdır.`;
    }

    return "";
  }, [studentAge, selectedGroup?.course_type]);

  /*
   * ==========================================================
   * ŞUBEYE GÖRE GRUP
   * ==========================================================
   */

  const availableGroups =
    groups.filter(
      (group) =>
        !branchId ||
        group.branch_id ===
          branchId
    );

  /*
   * ==========================================================
   * KURS TÜRÜNE GÖRE PAKET
   * ==========================================================
   */

  const [showOtherPackages, setShowOtherPackages] = useState(Boolean(initialPackage && !packageMatchesCourse(initialPackage.course_type, initialGroup?.course_type)));
  const compatiblePackages = packages.filter(item=>packageMatchesCourse(item.course_type, selectedGroup?.course_type));
  const availablePackages = showOtherPackages ? packages : compatiblePackages;

  /*
   * ==========================================================
   * BİTİŞ TARİHİ
   * ==========================================================
   */

  const endDate =
    useMemo(
      () =>
        calculateEndDate(
          startDate,
          weekdays,
          lessonCount
        ),

      [
        startDate,
        weekdays,
        lessonCount,
      ]
    );

  /*
   * ==========================================================
   * GRUP SAATİ
   * ==========================================================
   */

  const hoursForDay = (day:number) => [...new Set((selectedGroup?.schedules || [])
    .filter(slot=>slot.weekday===day)
    .map(slot=>slot.start_time.slice(0,5)+" - "+slot.end_time.slice(0,5)))].sort().join(" / ");
  const slotsByDay = [...new Set(weekdays)].sort((a,b)=>(a||7)-(b||7))
    .map(day=>({day,hours:hoursForDay(day) || "—"}));
  const timeText = !slotsByDay.length ? "—" : slotsByDay.every(slot=>slot.hours===slotsByDay[0].hours)
    ? slotsByDay[0].hours : slotsByDay.map(slot=>dayNames[slot.day]+" "+slot.hours).join(" · ");

  /*
   * ==========================================================
   * ÖDEME DURUMU
   * ==========================================================
   */

  const currentEnrollmentPayments =
    activeEnrollment
      ? payments.filter(
          (item) =>
            item.enrollment_id ===
              activeEnrollment.id &&
            item.payment_status !==
              "cancelled" &&
            !item.cancelled_at
        )

      : [];

  const totalPaid =
    currentEnrollmentPayments.reduce(
      (
        sum,
        item
      ) =>
        sum +
        Number(
          item.amount ||
            0
        ),

      0
    );

  const packagePrice =
    Number(
      selectedPackage?.price ||
        0
    );

  const remainingPayment =
    Math.max(
      0,
      packagePrice -
        totalPaid
    );

  const paymentStatus =
    totalPaid <= 0
      ? "Bekleniyor"

      : packagePrice > 0 &&
          totalPaid <
            packagePrice
        ? "Kısmi Ödeme"

        : "Ödendi";

  const isStandardLessonCount =
    lessonCount === 8 || lessonCount === 12;

  const requiresManagerApproval =
    !isStandardLessonCount;

  const customApproval =
    draftData.custom_lesson_approval &&
    typeof draftData.custom_lesson_approval === "object"
      ? (draftData.custom_lesson_approval as Record<string, unknown>)
      : null;

  const customApprovalLessonCount =
    Number(customApproval?.lesson_count || 0);

  const customApprovalMatches =
    requiresManagerApproval &&
    customApprovalLessonCount === lessonCount;

  const customApprovalStatus =
    customApprovalMatches
      ? String(customApproval?.status || "")
      : "";

  const customApprovalPending =
    customApprovalStatus === "pending";

  const customApprovalApproved =
    customApprovalStatus === "approved";

  const customApprovalRejected =
    customApprovalStatus === "rejected";

  /*
   * ==========================================================
   * ŞUBE KONUMU
   * ==========================================================
   */

  const locationUrl =
    poolPage(selectedBranch?.name || "") ||
    communicationFallback;

  /*
   * ==========================================================
   * MESAJ DEĞİŞKENLERİ
   * ==========================================================
   */
    function packageDisplay(name:string,count:number) {
    const base=name.trim().replace(/\s*(?:[·-]\s*)?\(?\d+\s*ders\)?\s*$/i,"").trim();
    return [base,count+" Ders"].filter(Boolean).join(" · ");
  }
  const generatedMessage = pendingRegistration ? "" : template;

  /*
   * ==========================================================
   * WHATSAPP
   * ==========================================================
   */

  const whatsappPhone =
    normalizeWhatsAppPhone(
      (consent?.registration_for==="adult"?student.phone:consent?.registration_for==="child"?student.guardian_phone:student.guardian_phone||student.phone) || "");

  /*
   * ==========================================================
   * SCROLL
   * ==========================================================
   */

  const showConfirmedMessage=completed && !pendingRegistration;
  const [step,setStep]=useState(showConfirmedMessage ? 3 : 0);
  const snapshot=consent?.form_snapshot as {health?:{note?:string};consents?:{media?:{values?:Record<string,string>;confirmed?:boolean}}} | null;
  const media=snapshot?.consents?.media;
  const healthNote=snapshot?.health?.note || consent?.health_note;
  const bar=useRef<HTMLDivElement>(null);
  const original=useRef<HTMLDialogElement>(null);
  const [allDays,setAllDays]=useState(false);
  const days=[1,2,3,4,5,6,0];
  const scheduled=(day:number)=>Boolean(hoursForDay(day)) || weekdays.includes(day);
  const unused=days.filter(day=>!scheduled(day)).length;
  function openOriginal(){
    original.current?.showModal();
    original.current?.querySelector(".regScroll")?.scrollTo(0,0);
  }
  useEffect(()=>{
    const links=document.querySelectorAll('.completionPage a[href="#original-registration"]');
    function show(event:Event){event.preventDefault();openOriginal();}
    links.forEach(link=>link.addEventListener("click",show));
    return ()=>links.forEach(link=>link.removeEventListener("click",show));
  },[]);
  function go(index:number){
    setStep(index);
    if(!((window.location.hash==="#whatsapp" && index===3)||(window.location.hash==="#notlar" && index===2)))
      window.history.replaceState(window.history.state,"",["#kayit-plani","#odeme","#onaylar","#registration-review"][index]);
    requestAnimationFrame(()=>bar.current?.scrollIntoView({block:"start"}));
  }
  useEffect(()=>{
    function sync(){
      const hash=window.location.hash;
      if(["#registration-review","#whatsapp"].includes(hash))go(3);
      else if(["#notlar","#onaylar"].includes(hash))go(2);
      else if(hash==="#odeme")go(1);
      else if(hash==="#kayit-plani")go(0);
    }
    if(showConfirmedMessage){
      window.history.replaceState(window.history.state,"","#whatsapp");
      go(3);
    } else sync();
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[showConfirmedMessage]);

  /*
   * ==========================================================
   * GRUP DEĞİŞİMİ
   * ==========================================================
   */

  function handleGroupChange(
    value: string
  ) {
    setGroupId(
      value
    );

    const group =
      groups.find(
        (item) =>
          item.id ===
          value
      );

    if (!group) {
      setWeekdays([]);

      setCoachId("");

      return;
    }

    setBranchId(
      group.branch_id
    );

    setCoachId(
      group.primary_coach_id ||
        ""
    );

    /*
     * Grup programı varsayılan gelir.
     */

    setWeekdays(
      [
        ...new Set(
          group.schedules.map(
            (item) =>
              item.weekday
          )
        ),
      ].sort()
    );

    /*
     * Seçili paket yeni kurs türüyle uyumsuzsa temizle.
     */

    const currentPackage =
      packages.find(
        (item) =>
          item.id ===
          packageId
      );

    if (
      currentPackage && !packageMatchesCourse(currentPackage.course_type, group.course_type)
    ) {
      setPackageId("");
    }
  }

  /*
   * ==========================================================
   * PAKET DEĞİŞİMİ
   * ==========================================================
   */

  function handlePackageChange(
    value: string
  ) {
    setPackageId(
      value
    );

    const selected =
      packages.find(
        (item) =>
          item.id ===
          value
      );

    if (
      selected
    ) {
      setLessonCount(
        Math.min(
          100,
          Math.max(
            1,
            selected.lesson_count
          )
        )
      );
    }
  }

  /*
   * ==========================================================
   * BAŞLANGIÇ TARİHİ
   *
   * Vade manuel değiştirilmediyse beraber değişir.
   * ==========================================================
   */

  function handleStartDate(
    value: string
  ) {
    setStartDate(
      value
    );

    if (
      !dueDateManual
    ) {
      setPaymentDueDate(
        value
      );
    }
  }

  /*
   * ==========================================================
   * VADE TARİHİ
   * ==========================================================
   */

  function handleDueDate(
    value: string
  ) {
    setPaymentDueDate(
      value
    );

    /*
     * Başlangıç tarihinden farklıysa manuel kabul edilir.
     */

    setDueDateManual(
      value !==
        startDate
    );
  }

  /*
   * ==========================================================
   * MESAJ KOPYALA
   * ==========================================================
   */

  async function copyMessage() {
    const text =
      message ||
      generatedMessage;

    if (
      !message
    ) {
      setMessage(
        text
      );
    }

    await navigator
      .clipboard
      .writeText(
        text
      );

    setCopied(
      true
    );

    window.setTimeout(
      () =>
        setCopied(
          false
        ),

      1800
    );
  }

  /*
   * ==========================================================
   * VADE GEÇMİŞ Mİ?
   * ==========================================================
   */

  const dueReminder =
    Boolean(
      paymentDueDate
    ) &&
    new Date(
      `${paymentDueDate}T23:59:59`
    ).getTime() <
      Date.now() &&
    paymentStatus !==
      "Ödendi";

  /*
   * ==========================================================
   * RENDER
   * ==========================================================
   */

  const plannedSessions = useMemo(() => {
    if (!startDate || !weekdays.length || !Number.isInteger(lessonCount) || lessonCount < 1 || lessonCount > 100) return [];
    const day = new Date(startDate + "T12:00:00");
    const result: string[] = [];
    for (let step = 0; step < 730 && result.length < lessonCount; step++) {
      if (weekdays.includes(day.getDay())) result.push(day.toISOString().slice(0,10));
      day.setDate(day.getDate()+1);
    }
    return result;
  }, [startDate, weekdays, lessonCount]);

  const registrationPlanKey=JSON.stringify([branchId,groupId,packageId,startDate,lessonCount,[...weekdays].sort(),paymentDueDate,coachId]);
  const originalPlan=useRef(registrationPlanKey);
  const messageSent=rawMessageSent && (message||generatedMessage)===(confirmedInSession||confirmedMessageBody);
  function editText(value:string){
    setMessage(value);setWhatsappOpened(false);setMessageSent(false);
    setMessageSaveFeedback("");messageInteractionId.current=null;
  }

  const periodOverview = pendingRegistration ? (
    <section className="regSummary" aria-live="polite">
      <h2>Kayıt özeti <button type="button" onClick={()=>go(0)}>Düzenle</button></h2>
      {[
        ["Şube",selectedBranch?.name],["Grup",selectedGroup?.name],
        ["Paket",selectedPackage?.name],["Ders hakkı",lessonCount+" ders · Haftada "+weekdays.length+" gün"],
        ["Ders günleri",slotsByDay.map(s=>dayNames[s.day]).join(", ")],["Ders saati",timeText],
        ["Başlangıç tarihi",formatNumericDate(startDate)],["İlk ders",formatNumericDate(plannedSessions[0])],
        ["Bitiş tarihi",formatNumericDate(endDate)],["Vade tarihi",formatNumericDate(paymentDueDate)],
        ["Kalan tutar",selectedPackage ? money(remainingPayment) : "—"]
      ].map(([label,value])=><span key={label}>{label}<b>{value || "—"}</b></span>)}
    </section>
  ) : (
    <div style={{gridColumn:"1 / -1",minWidth:0,background:"linear-gradient(115deg,#092550,#104b97)",color:"white",borderRadius:18,padding:18,marginBlock:14,overflowWrap:"anywhere"}} aria-live="polite">
      <div style={{fontWeight:700,fontSize:12,letterSpacing:1.1,color:"#bde4ff"}}>DERS DÖNEMİ</div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,112px),1fr))",gap:14,marginTop:12}}>
        {[
          ["Başlangıç tarihi",formatNumericDate(startDate)],
          ["Planlanan bitiş",formatNumericDate(endDate)],
          ["İlk ders",formatNumericDate(plannedSessions[0])],
          ["Ödeme vadesi",formatNumericDate(paymentDueDate)],
        ].map(([label,value]) => <div key={label}>
          <div style={{fontSize:13,color:"#deedff"}}>{label}</div>
          <div style={{fontSize:18,fontWeight:800,color:"white"}}>{value}</div>
        </div>)}
      </div>
      <div style={{height:3,borderRadius:4,background:"linear-gradient(90deg,#ff9739,#ffd084,#69dfdf)",marginBlock:14}}/>
      <div>{lessonCount} ders · Haftada {weekdays.length} gün</div>
      {selectedGroup && <div style={{marginTop:6}}>{timeText}</div>}
      {selectedPackage && <div style={{fontWeight:700}}>Kalan tutar · {remainingPayment.toLocaleString("tr-TR",{style:"currency",currency:"TRY"})}</div>}
    </div>
  );

  return (
    <form
      action={saveRegistrationDraft}
      className="registrationShell sprintFlow" onSubmit={e=>{if(!(e.nativeEvent as SubmitEvent).submitter)e.preventDefault()}} data-step={step}
      onInvalidCapture={event=>{
        const field=event.target as HTMLInputElement;
        setStep(field.closest(".paymentCard")?1:field.closest(".planCard")?0:2);
        requestAnimationFrame(()=>field.focus());
      }}
    >

      {/*
       * =====================================================
       * HIDDEN ALANLAR
       * =====================================================
       */}

      <input
        type="hidden"
        name="student_id"
        value={student.id}
      />

      <input
        type="hidden"
        name="active_enrollment_id"
        value={
          activeEnrollment?.id ||
          ""
        }
      />

      <input
        type="hidden"
        name="total_lessons"
        value={lessonCount}
      />

      <input
        type="hidden"
        name="planned_end_date"
        value={
          endDate ||
          ""
        }
      />

      <input
        type="hidden"
        name="message_body"
        value={message || generatedMessage}
      />

      <input
        type="hidden"
        name="recipient"
        value={
          student.guardian_phone ||
          student.phone ||
          ""
        }
      />

      <input
        type="hidden"
        name="whatsapp_opened"
        value={whatsappOpened ? "on" : ""}
      />

      {/*
       * =====================================================
       * ÜST SABİT MENÜ
       * =====================================================
       */}

      {step===3 && pendingRegistration && !consent?.rules_accepted && <p role="alert">Ön kayıt kurallarının kabulü eksik. Kontrol bölümüne dönün.</p>}
<dialog ref={original} className="regOriginal" aria-label="Orijinal başvuru">
          <div className="regDialogBar"><button type="button" onClick={()=>original.current?.close()}>← Kesin kayda dön</button></div>
          <div className="regScroll" tabIndex={0}>
          <h2>Orijinal başvuru</h2>
          <p>{student.first_name} {student.last_name} · {student.student_number}</p>
          <SnapshotView snapshot={consent?.form_snapshot && typeof consent.form_snapshot==="object" ? consent.form_snapshot as Record<string,unknown> : null}/>
          <p>Okul kuralları · {consent?.rules_accepted?"Kabul edildi":"Onay bulunamadı"}</p>
          <p>Sağlık beyanı · {consent?.health_declaration?"Kayıtlı":"Beyan bulunamadı"}</p>
          <p>WhatsApp izni · {consent?.whatsapp_permission?"Var":"Onay bulunamadı"}</p>
          {healthNote && <p>Sağlık notu · {healthNote}</p>}
          {consent?.accepted_at && <p>Başvuru · {formatDateTime(consent.accepted_at)}</p>}
          <p>Form · {consent?.form_version || "—"} · Kurallar · {consent?.rules_version || "—"}</p>
          <h3>Başvuru anındaki görsel izinleri</h3>
          {media?.values ? Object.entries({capture:"Fotoğraf ve video çekimi",web:"Web sitesi",instagram:"Instagram",facebook:"Facebook",google:"Google",ads:"Ücretli reklamlar"}).map(([k,title])=><div className="preInfo" key={k}><span>{title}</span><strong>{media.values?.[k]==="no"?"Hayır":media.values?.[k]==="yes" && media.confirmed && media.values.capture==="yes"?"Evet":"İzin alınmadı"}</strong></div>) : <p>İzin kaydı yok.</p>}
          </div>
        </dialog>
              <div className="flowTabs" ref={bar}>
        {(["calendar","wallet","health","whatsapp"] as const).map((icon,i)=>
          <button key={icon} type="button" aria-pressed={step===i} onClick={()=>go(i)}>
            <Icon name={icon}/>{["Plan","Ödeme","Kontrol","Mesaj & Onay"][i]}
          </button>)}
      </div>
      <div hidden={step!==0} className="flowDates">
      {plannedSessions.length > 0 && (
        <details open className="regCalendar">
          <summary><Icon name="calendar"/>Ders takvimi · {plannedSessions.length} seans</summary>
          <ol>
            {plannedSessions.map((date,i) => {
              const day = new Date(date+"T12:00:00");
              const time = hoursForDay(day.getDay());
              return <li key={date}>
                <details>
                  <summary><Icon name="calendar" size={16}/>{day.toLocaleDateString("tr-TR",{day:"2-digit",month:"short"})}</summary>
                  <small>{i+1}. ders · {formatNumericDate(date)} · {day.toLocaleDateString("tr-TR",{weekday:"long"})} {time}</small>
                </details>
              </li>
            })}
          </ol>
          <strong>Haftada {weekdays.length} gün · {lessonCount} ders</strong>
          <small>Tesis iptalleri ve telafiler tahmini takvime dahil değildir.</small>
        </details>
      )}
      </div>
      {/*
       * =====================================================
       * 01 KAYIT PLANI
       * =====================================================
       */}

      <section
        ref={planRef}
        id="kayit-plani"
        className="wizardCard planCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon">
            <Icon name="calendar" />
          </div>

          <div>

            <p>
              01 · KAYIT PLANI
            </p>

            <h2>
              Ders planı
            </h2>

            <span>
              Seçimler birbirine bağlı çalışır ve bitiş tarihi otomatik hesaplanır.
            </span>

          </div>

        </div>

        <div className="formGrid">

          <label>

            <span>
              Doğum tarihi
            </span>

            <input
              value={formatNumericDate(student.birth_date)}
              readOnly
              aria-label="Ön kayıt formundan gelen doğum tarihi"
            />

            <small className="fieldHint">
              Ön kayıttan
            </small>

          </label>

          <label>

            <span>
              Şube
            </span>

            <select
              name="branch_id"
              value={branchId}
              onChange={(
                event
              ) => {
                setBranchId(
                  event.target.value
                );

                setGroupId("");

                setCoachId("");

                setWeekdays([]);
              }}
              required
            >

              <option value="">
                Şube seçiniz
              </option>

              {branches.map(
                (branch) => (
                  <option
                    key={
                      branch.id
                    }
                    value={
                      branch.id
                    }
                  >
                    {branch.name}
                  </option>
                )
              )}

            </select>

          </label>

          <label>

            <span>
              Grup
            </span>

            <select
              name="group_id"
              title={selectedGroup?.name} value={groupId}
              onChange={(
                event
              ) =>
                handleGroupChange(
                  event.target.value
                )
              }
              required
            >

              <option value="">
                Grup seçiniz
              </option>

              {availableGroups.map(
                (group) => (
                  <option
                    key={
                      group.id
                    }
                    value={
                      group.id
                    }
                  >
                    {selectedBranch?.name && group.name.startsWith(selectedBranch.name+" · ") ? group.name.slice(selectedBranch.name.length+3) : group.name}
                  </option>
                )
              )}

            </select>

          </label>

          <label>

            <span>
              Kurs türü
            </span>

            <input
              value={
                selectedGroup
                  ?.course_type ||
                "Grup seçiniz"
              }
              readOnly
            />

          </label>

          {ageCourseWarning ? (
            <div
              role="status"
              aria-live="polite"
              style={{
                gridColumn: "1 / -1",
                border: "1px solid #f2c46d",
                background: "#fff8e8",
                color: "#7a4a00",
                borderRadius: 12,
                padding: "11px 13px",
                fontSize: 13,
                fontWeight: 800,
                lineHeight: 1.45,
              }}
            >
              ⚠️ Yaş / kurs türü kontrolü: {ageCourseWarning}
            </div>
          ) : null}

          <label>

            <span>
              Eğitmen
            </span>

            <select
              name="coach_id"
              value={coachId}
              onChange={(
                event
              ) =>
                setCoachId(
                  event.target.value
                )
              }
            >

              <option value="">
                Grup eğitmeni
              </option>

              {coaches.map(
                (coach) => (
                  <option
                    key={
                      coach.id
                    }
                    value={
                      coach.id
                    }
                  >
                    {coach.full_name ||
                      "İsimsiz Eğitmen"}
                  </option>
                )
              )}

            </select>

          </label>

          <label>

            <span>
              Paket
            </span>

            <select
              name="package_id"
              value={packageId}
              onChange={(
                event
              ) =>
                handlePackageChange(
                  event.target.value
                )
              }
            >

              <option value="">
                Özel / Paket seçmeden
              </option>

              {availablePackages.map(
                (item) => (
                  <option
                    key={
                      item.id
                    }
                    value={
                      item.id
                    }
                  >
                    {packageDisplay(item.name, Number(item.lesson_count))}
                    {" · "}
                    {money(
                      item.price
                    )}
                  </option>
                )
              )}

            </select>

          </label>

          <div style={{gridColumn:"1 / -1"}}>
            {!compatiblePackages.length ? <p role="status">Bu kurs türüne uygun aktif paket tanımlı değil. Paketler sayfasından paket ekleyebilir veya aşağıdaki seçeneği açarak mevcut bir paketi bilinçli olarak seçebilirsiniz.</p> : null}
            <label><input type="checkbox" name="allow_cross_course_package" checked={showOtherPackages} onChange={event=>{setShowOtherPackages(event.target.checked);if(!event.target.checked && !compatiblePackages.some(p=>p.id === packageId))setPackageId("");}}/> Diğer kurs paketlerini göster · Ders sayısını ve ücreti kontrol ettim</label>
          </div>
          <div className="regCount"><span>Ders sayısı</span><div><button type="button" aria-label="Ders azalt" onClick={()=>setLessonCount(Math.max(1,lessonCount-1))}>−</button>

            <input
              aria-label="Ders sayısı" type="number"
              min={1}
              max={100}
              step={1}
              value={
                lessonCount
              }
              onChange={(
                event
              ) =>
                setLessonCount(
                  Math.min(
                    100,
                    Math.max(
                      1,
                      Number(
                        event
                          .target
                          .value
                      ) ||
                        1
                    )
                  )
                )
              }
              required
            /><button type="button" aria-label="Ders artır" onClick={()=>setLessonCount(Math.min(100,Number(lessonCount)+1))}>+</button></div>

            {requiresManagerApproval ? (
              <small
                style={{
                  color: customApprovalApproved
                    ? "#15803d"
                    : customApprovalRejected
                      ? "#b91c1c"
                      : "#b45309",
                  fontWeight: 800,
                }}
              >
                {customApprovalApproved
                  ? `Yönetici onayı alındı ✓ · ${lessonCount} ders`
                  : customApprovalPending
                    ? `Yönetici onayı bekleniyor · ${lessonCount} ders`
                    : customApprovalRejected
                      ? `${lessonCount} ders talebi reddedildi. Düzenleyip yeniden gönderebilirsiniz.`
                      : `Yönetici onayı gerekir. Standart ders sayıları 8 ve 12'dir.`}
              </small>
            ) : null}

          </div>

          <div className="regDatePair">
            <h3><Icon name="calendar"/>Ders tarihleri</h3>
          <label>

            <span>
              Başlangıç
            </span>

            <input
              name="start_date"
              type="date"
              value={
                startDate
              }
              onChange={(
                event
              ) =>
                handleStartDate(
                  event.target.value
                )
              }
              required
            />

          </label>

          <label>

            <span>
              Bitiş
            </span>

            <input
              value={
                formatNumericDate(endDate)
              }
              readOnly
            />

          </label>
          </div>
        </div>
        {plannedSessions[0] && plannedSessions[0]!==startDate && <div role="status" style={{padding:14,borderRadius:12,background:"#fff6e8",color:"#773600",gridColumn:"1/-1"}}>
          Seçilen tarihte ders yok. İlk ders {formatNumericDate(plannedSessions[0])} günü yapılacak.
          <button type="button" onClick={()=>handleStartDate(plannedSessions[0])}>İlk dersi başlangıç yap</button>
          {dueDateManual && <small>Elle seçilen ödeme vadesi korunur.</small>}
        </div>}

        {/*
         * ---------------------------------------------------
         * GERÇEK KATILIM GÜNLERİ
         * ---------------------------------------------------
         */}

        <div className="dayPicker" data-preserve-date={Boolean(draftData.start_date || restoredStart || activeEnrollment)}>

          <span>
            <Icon name="clock"/> Katılım günleri
          </span>

          <div>

{days.filter(day=>allDays || scheduled(day) || unused===7).map(day=>{
                  const value=String(day), label=dayNames[day];











                const selected =
                  weekdays.includes(
                    day
                  );

                return (
                  <label
                    key={
                      value
                    }
                    className={
                      selected
                        ? "selected"
                        : ""
                    }
                  >

                    <input
                      type="checkbox"
                      name="lesson_weekdays"
                      value={day}
                      checked={
                        selected
                      }
                      onChange={(
                        event
                      ) =>
                        setWeekdays(
                          (
                            current
                          ) =>
                            event
                              .target
                              .checked
                              ? [
                                  ...new Set(
                                    [
                                      ...current,
                                      day,
                                    ]
                                  ),
                                ].sort()

                              : current.filter(
                                  (
                                    item
                                  ) =>
                                    item !==
                                    day
                                )
                        )
                      }
                    />

<span>{label}</span><small>{hoursForDay(day) || "Program saati yok"}</small>

                  </label>
                );
              }
            )}

          </div>
{unused>0 && unused<7 && <button className="regMore" type="button" aria-expanded={allDays} onClick={()=>setAllDays(v=>!v)}>{allDays?"Diğer günleri kapat":`Diğer ${unused} gün · Seans yok`}</button>}
        </div>

        {/*
         * ---------------------------------------------------
         * ÖZET
         * ---------------------------------------------------
         */}

        {!plannedSessions.length && <p role="status">Takvim için başlangıç tarihi ve katılım günlerini seçin.</p>}
      </section>

      {/*
       * =====================================================
       * 02 ÖDEME & VADE
       * =====================================================
       */}

      <section
        ref={paymentRef}
        id="odeme"
        className="wizardCard paymentCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon">
            <Icon name="wallet" />
          </div>

          <div>

            <p>
              02 · ÖDEME & VADE
            </p>

            <h2>
              Ödeme özeti
            </h2>

            <span>
              Vade, başlangıç tarihidir. Elle seçilen tarih korunur.
            </span>

          </div>          <strong className={`regBalanceBadge ${paymentStatus==="Ödendi"?"paid":dueReminder?"late":"pending"}`} aria-label={`Ödeme durumu ${paymentStatus}`}>{paymentStatus}</strong>
















        </div>

        <div className="regAmounts"><span>Paket ücreti <b>{money(packagePrice)}</b></span><span>Ödenen <b>{money(totalPaid)}</b></span><span>Kalan tutar <b>{money(remainingPayment)}</b></span></div>
        <div className="paymentOverview">

          {/*
           * -------------------------------------------------
           * ÖDEME DURUMU
           * -------------------------------------------------
           */}



          {/*
           * -------------------------------------------------
           * VADE
           * -------------------------------------------------
           */}

          <label className="dueDateField">

            <span>
              Ödeme Vade Tarihi
            </span>

            <input
              name="payment_due_date"
              type="date"
              value={
                paymentDueDate
              }
              onChange={(
                event
              ) =>
                handleDueDate(
                  event.target.value
                )
              }
              required
            />

            {/*
             * Checkbox kullanıcıya gösterilmiyor.
             * Server action manuel tarih olup olmadığını buradan bilir.
             */}

            <input
              type="checkbox"
              name="payment_due_date_manual"
              checked={
                dueDateManual
              }
              onChange={(
                event
              ) => {
                const checked =
                  event.target.checked;

                setDueDateManual(
                  checked
                );

                if (
                  !checked
                ) {
                  setPaymentDueDate(
                    startDate
                  );
                }
              }}
              className="hiddenCheckbox"
            />
            <button type="button" className="sectionLink buttonLink" onClick={()=>handleDueDate(startDate)}>Başlangıç tarihini kullan</button>
            <small>

              {dueDateManual
                ? "Vade elle değiştirildi. Başlangıç tarihi değişse bile korunur."

                : "Otomatik vade: kurs başlangıç tarihi."}

            </small>

          </label>

        </div>

        {/*
         * ---------------------------------------------------
         * ÖDEME NOTU
         * ---------------------------------------------------
         */}

        <label className="wideField">

          <span>
            Ödeme Notu
          </span>

          <textarea
            name="payment_note"
            value={
              paymentNote
            }
            onChange={(
              event
            ) =>
              setPaymentNote(
                event.target.value
              )
            }
            rows={3}
            placeholder="Örn. Veli ile görüşüldü, 15 Eylül tarihinde ödeme yapacağını belirtti."
          />

        </label>

        {/*
         * ---------------------------------------------------
         * VADE GEÇMİŞ UYARISI
         * ---------------------------------------------------
         */}

        {dueReminder ? (
          <div className="warningInline">

            <Icon name="clock" />

            <div>

              <strong>
                Ödeme vadesi geçmiş görünüyor.
              </strong>

              <span>
                Ödeme alınmadıysa Ödemeler Merkezi üzerinden işlemi takip edin.
              </span>

            </div>

          </div>
        ) : null}
{pendingRegistration ? <p className="regPlanInfo">Tahsilat kesin kayıttan sonra açılır. <button type="button" className="regMore" onClick={()=>paymentRef.current?.querySelector<HTMLInputElement>('[name="payment_due_date"]')?.focus()}>Vade belirle</button></p> :
        <button type="button" className="regPay" data-student-finance-action="payment">Ödeme al / Plan hazırla</button>}
      </section>

      {/*
       * =====================================================
       * 03 SAĞLIK & KURALLAR
       * =====================================================
       */}

      <section
        ref={consentRef}
        id="onaylar"
        className="wizardCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon">
            <Icon name="document" />
          </div>

          <div>

            <p>
              03 · OTOMATİK KONTROLLER
            </p>

            <h2>
              Sağlık beyanı ve kurallar
            </h2>

            <span>
              Bu bilgiler tekrar işaretlenmez; ön kayıt elektronik kabul kaydından otomatik okunur.
            </span>

          </div>

<button type="button" className="sectionLink buttonLink" onClick={openOriginal}>Orijinal ön kaydı gör ›</button>













        </div>

        <div className="statusCardGrid">

          {/*
           * -------------------------------------------------
           * SAĞLIK
           * -------------------------------------------------
           */}

          <article
            className={
              `statusCard ${
                consent?.health_declaration
                  ? "ok"
                  : "danger"
              }`
            }
          >

            <span className="statusIcon">
              <Icon name="health" />
            </span>

            <div>

              <small>
                Sağlık Beyanı
              </small>

              <strong>
                {consent?.health_declaration ? "Beyan Kayıtlı"
                  : "Kayıt Bulunamadı"}
              </strong>

              <p>

                {consent?.health_note
                  ? "Sağlık notu mevcut. Detayı inceleyin."

                  : consent
                    ? "Sağlık notu girilmemiş."

                    : "Ön kayıt elektronik kabul kaydı bulunamadı."}

              </p>

            </div>

            {consent
              ?.health_note ? (
              <button
                type="button"
                onClick={() =>
                  setHealthOpen(
                    (
                      current
                    ) =>
                      !current
                  )
                }
              >
                {healthOpen
                  ? "Kapat"
                  : "Detay"}
              </button>
            ) : null}

          </article>

          {/*
           * -------------------------------------------------
           * KURALLAR
           * -------------------------------------------------
           */}

          <article
            className={
              `statusCard ${
                consent?.rules_accepted
                  ? "ok"
                  : "danger"
              }`
            }
          >

            <span className="statusIcon">
              <Icon name="check" />
            </span>

            <div>

              <small>
                Yüzme Okulu Kuralları
              </small>

              <strong>

                {consent?.rules_accepted
                  ? "Okundu ve Kabul Edildi"

                  : "Onay Bulunamadı"}

              </strong>

              <p>

                {consent?.rules_accepted
                  ? `${consent.rules_version || "Kural sürümü"} · ${formatDateTime(
                      consent.accepted_at
                    )}`

                  : "Kesin kayıt için kurallar kabul kaydı gereklidir."}

              </p>

            </div>

          </article>

        </div>

        {/*
         * ---------------------------------------------------
         * SAĞLIK NOTU DETAYI
         * ---------------------------------------------------
         */}

        {healthOpen &&
        consent?.health_note ? (
          <div className="healthDetail">

            <div>
              <Icon name="health" />
            </div>

            <div>

              <small>
                ÖN KAYITTA BİLDİRİLEN SAĞLIK NOTU
              </small>

              <strong>
                {consent.health_note}
              </strong>

              <span>
                Kabul zamanı:{" "}
                {formatDateTime(
                  consent.accepted_at
                )}
              </span>

            </div>

          </div>
        ) : null}

      </section>

      {/*
       * =====================================================
       * 04 MALZEME
       * =====================================================
       */}

      <section
        className="wizardCard materialsCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon">
            <Icon name="gift" />
          </div>

          <div>

            <p>
              04 · MALZEME
            </p>

            <h2>
              Malzeme teslimi
            </h2>

            <span>
              Fiziksel teslimi kayıt sırasında işaretleyin.
            </span>

          </div>

        </div>

        {/*
         * Şimdilik yalnız fiziksel teslim işaretlemesi.
         *
         * Ürün/fiyat burada hardcode edilmiyor.
         */}

        <label className="physicalCheck">

          <input
            type="checkbox"
            name="swim_cap_delivered"
            defaultChecked={
              Boolean(
                draft?.swim_cap_delivered
              )
            }
          />

          <span>

            <strong>
              Teslim edildi
            </strong>

            <small>
              Kayıt sırasında verilecek fiziksel malzeme öğrenciye teslim edildi.
            </small>

          </span>

        </label>

      </section>

      {/*
       * =====================================================
       * 05 NOTLAR & HATIRLATMALAR
       * =====================================================
       */}

      {student.status !== "active" ? (
      <section
        ref={notesRef}
        id="notlar"
        className="wizardCard notesCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon">
            <Icon name="note" />
          </div>

          <div>

            <p>
              05 · NOTLAR & HATIRLATMALAR
            </p>

            <h2>
              Tarihli öğrenci notları
            </h2>

            <span>
              Notu kaydedin; gerekiyorsa takip tarihini ve saatini belirleyin.
            </span>

          </div>

        </div>

        {/*
         * ---------------------------------------------------
         * NOT EKLE
         * ---------------------------------------------------
         */}

        <div className="noteComposer">

          <label>

            <span>
              Yeni Not
            </span>

            <textarea
              name="note_text"
              rows={4}
              placeholder="Örn. Veli ile görüşüldü, ödeme için tekrar aranacak."
            />

          </label>

          <label>

            <span>
              Hatırlatma Tarihi / Saati
            </span>

            <input
              name="reminder_at"
              type="datetime-local"
            />

            <small>
              Boş bırakırsanız normal not olarak kaydedilir.
            </small>

          </label>

          <button
            type="submit"
            formAction={
              addRegistrationNote
            }
            className="secondaryAction"
          >

            <Icon
              name="note"
              size={18}
            />

            Notu Kaydet

          </button>

        </div>

        {/*
         * ---------------------------------------------------
         * GEÇMİŞ NOTLAR
         * ---------------------------------------------------
         */}

        <div className="noteTimeline">

          {notes.length ? (
            notes.map(
              (note) => (
                <article
                  key={
                    note.id
                  }
                  className={
                    note.reminder_completed
                      ? "done"
                      : ""
                  }
                >

                  <div className="timelineDot" />

                  <div>

                    <div className="noteMeta">

                      <strong>
                        {note.title ||
                          "Kayıt Notu"}
                      </strong>

                      <span>
                        {formatDateTime(
                          note.performed_at
                        )}
                      </span>

                    </div>

                    <p>
                      {note.description ||
                        "—"}
                    </p>

                    {note.reminder_at ? (
                      <div className="reminderBadge">

                        <Icon
                          name="clock"
                          size={15}
                        />

                        {note.reminder_completed
                          ? "Tamamlandı · "
                          : "Hatırlatma · "}

                        {formatDateTime(
                          note.reminder_at
                        )}

                      </div>
                    ) : null}

                  </div>

                </article>
              )
            )
          ) : (
            <div className="emptyState">
              Henüz kayıt notu eklenmemiş.
            </div>
          )}

        </div>

      </section>
      ) : null}

      {/*
       * =====================================================
       * 06 WHATSAPP
       * =====================================================
       */}

      {!pendingRegistration && generatedMessage && originalPlan.current===registrationPlanKey ? <section
        ref={messageRef}
        id="whatsapp"
        className="wizardCard messageCard"
      >

        <div className="sectionHeading">

          <div className="sectionIcon whatsappIcon">
            <Icon name="whatsapp" />
          </div>

          <div>

            <p>
              06 · WHATSAPP
            </p>

            <h2>
              Kayıt onayı ve eğitim bilgileri
            </h2>

            <span>
              Seçilen havuzun web sayfası mesaja otomatik eklenir.
            </span>

          </div>

          <button
            type="button"
            className="sectionLink buttonLink"
            onClick={()=>editText(generatedMessage)}
          >
            Mesajı Yenile
          </button>

        </div>

        {/*
         * ---------------------------------------------------
         * KONUM
         * ---------------------------------------------------
         */}

        <div className="locationPreview">

          <Icon name="location" />

          <div>

            <small>
              Mesaja eklenecek konum
            </small>

            <strong>
              {selectedBranch?.name ||
                "Şube seçilmedi"}
            </strong>

            <a
              href={
                locationUrl
              }
              target="_blank"
              rel="noreferrer"
            >

              {locationUrl !== communicationFallback
                ? "Havuz sayfasını aç"

                : "Şube özel konumu yok · İletişim sayfası kullanılacak"}

            </a>

          </div>

        </div>

        {/*
         * ---------------------------------------------------
         * MESAJ
         * ---------------------------------------------------
         */}

        <div style={{maxWidth:520,margin:"12px auto",borderRadius:16,overflow:"hidden",border:"1px solid #dce6ef"}}>
          <img src="/sprint-onay.png" width="100%" alt="Sprint Yüzme Okulu · Kaydınız onaylandı" />
          <div style={{padding:14,whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.45}}>{(message||generatedMessage).split(/(\*[^*\n]+\*|_[^_\n]+_)/g).map((part,i)=>i%2?part.startsWith("*")?<strong key={i}>{part.slice(1,-1)}</strong>:<em key={i}>{part.slice(1,-1)}</em>:part)}</div>
          <small style={{display:"block",padding:14}}>Alıcı · {whatsappPhone || "Telefon eksik"}<br/>Doğrudan paylaşımda şifre bağlantısı eklenmez.</small>
          <button style={{width:"100%",padding:12,minHeight:44,whiteSpace:"normal",borderRadius:12,border:"1px solid #bdd2ed",background:"#eef6ff",color:"#074384",fontWeight:700}} type="button" disabled={whatsappOpening||messageSaving} onClick={()=>manualCard(true)}>
            {nativeCard?"Logolu kart ve metni paylaş":"Kartı indir, metni kopyala ve WhatsApp’ı aç"}
          </button>
          <small style={{display:"block",padding:10}}>{nativeCard?"WhatsApp’ı seçin. Fotoğrafı ve açıklamayı göndermeden önce kontrol edin.":"Kartı WhatsApp’ta fotoğraf olarak ekleyip metni açıklamaya yapıştırın."}</small>
          <button style={{width:"100%",padding:12,minHeight:44,whiteSpace:"normal",borderRadius:12,border:"1px solid #bdd2ed",background:"#eef6ff",color:"#074384",fontWeight:700}} type="button" disabled={whatsappOpening||messageSaving} onClick={()=>manualCard(false)}>Numarayla aç · Yalnızca metin</button>
          {consent?.whatsapp_permission===true && <details><summary>Şifre bağlantılı paylaşım</summary>
          <button type="button" disabled={whatsappOpening||messageSaving} onClick={async e=>{
            if(!/^\d{10,15}$/.test(whatsappPhone)||!((message||generatedMessage).trim())||/[{}�]/.test(message||generatedMessage))return setMessageSaveFeedback("Telefon, izin ve mesajı kontrol edin.");
            if((messageSent||confirmedMessageAt)&&!window.confirm("Önceki gönderim kaydı var. Yeniden paylaşmak istiyor musunuz?"))return;
            setWhatsappOpening(true);
            try{
              const dispatch=await shareCard([student.id],whatsappPhone,message||generatedMessage);
              setupDispatch.current=dispatch;
              setMessageSent(false);setWhatsappOpened(true);
              messageInteractionId.current=crypto.randomUUID();
              await recordRegistrationMessage(false);
              setMessageSaveFeedback("Yalnızca WhatsApp’ta gönderdiyseniz gönderimi onaylayın.");
            }catch(err){setMessageSaveFeedback(err instanceof Error?err.message:"Paylaşım açılamadı.")}
            finally{setWhatsappOpening(false)}
          }}>Kartı şifre bağlantısıyla paylaş</button>
          <button             type="button" onClick={async (event) => { event.preventDefault();
              if (whatsappOpening || messageSaving || !/^\d{10,15}$/.test(whatsappPhone) || /[{}�]/.test(message||generatedMessage) || !(message||generatedMessage).trim() || (message||generatedMessage).length>4000) { event.preventDefault();setMessageSaveFeedback("Telefonu ve mesaj metnini kontrol edin."); return; }
              if((messageSent||confirmedMessageAt) && !window.confirm("Önceki gönderim kaydı var. Tekrar açmak istiyor musunuz?")){event.preventDefault();return;}
              if (!message) {
                setMessage(generatedMessage);
              }

              /*
               * WhatsApp bağlantısına gerçekten basılmadan
               * "Gönderildi" onayı açılamaz.
               * Tarayıcı WhatsApp içindeki Send tuşunu teknik olarak
               * göremez; bu yüzden açılış + personel teyidi birlikte kullanılır.
               */
              setMessageSent(false);
              setWhatsappOpening(true);
              try {
                setupDispatch.current=await openConfirmation([student.id],whatsappPhone,message||generatedMessage,null);
              } catch(e){setWhatsappOpening(false);setMessageSaveFeedback((e instanceof Error?e.message:"Portal bağlantısı hazırlanamadı.")+" Şifresiz göndermek için logolu kartı paylaşın.");return;}
              setWhatsappOpened(true);
              messageInteractionId.current = crypto.randomUUID();
              void recordRegistrationMessage(false).catch(() => setMessageSaveFeedback("WhatsApp açıldı; açılış kaydı kaydedilemedi. Gönderimden sonra onaylayın."));

              window.setTimeout(() => {
                setWhatsappOpening(false);
              }, 700);
            }}
          >

Şifre bağlantılı metni aç</button></details>}
          <a style={{display:"block",padding:10}} href="/sprint-onay.png" download="Sprint-Onay.png" onClick={()=>{
            if (!messageSent && !whatsappOpened) {
              setupDispatch.current="";
              messageInteractionId.current=crypto.randomUUID();
              setWhatsappOpened(true);
              setMessageSaveFeedback("Kartı indirdikten sonra WhatsApp’ta gönderin. Yalnızca gönderimden sonra onaylayın.");
            }
          }}>Kartı indir</a>

        </div>

        <textarea
          className="messageTextarea" disabled={whatsappOpening||messageSaving}
          value={
            message ||
            generatedMessage
          }
          onChange={event=>editText(event.target.value)}
          rows={18}
        />

        {consent?.whatsapp_permission!==true && <p>WhatsApp onayı kayıtlı değil. Doğrudan paylaşım hesap iznini değiştirmez.</p>}
        <div className="messageActions">

          <button
            type="button"
            onClick={
              copyMessage
            }
          >

            {copied
              ? "Kopyalandı ✓"
              : "Metni kopyala (şifre bağlantısız)"}

          </button>

          <button type="button" style={{background:"#087b51",color:"white",minHeight:46,padding:12,border:0,borderRadius:12,fontWeight:700}}
            disabled={whatsappOpening||messageSaving} onClick={()=>manualCard(true)}>
            <Icon name="whatsapp" size={18}/>{nativeCard?"WhatsApp · Logolu kartı paylaş":"Kartı indir ve WhatsApp’ı aç"}
          </button>
          {!nativeCard && <small>Bu cihazda fotoğrafı sohbete ekleyip kopyalanan metni açıklamaya yapıştırın.</small>}
          {(confirmedMessageAt || messageSent) && <button type="button" disabled={messageSaving||whatsappOpening} onClick={async()=>{
            setMessageSaving(true);
            try {
              const result=await syncRegistrationReceipt(student.id);
              setMessageSaveFeedback(result.message);
            }catch{setMessageSaveFeedback("Veli paneline aktarım doğrulanamadı.");}
            finally{setMessageSaving(false);}
          }}>Son onaylı mesajı veli paneline aktar</button>}
          {messageSaveFeedback && <p role="status">{messageSaveFeedback}</p>}
          <label className="sentCheck">

            <input
              type="checkbox"
              name="message_sent"
              checked={
                messageSent
              }
              disabled={!whatsappOpened || messageSaving || messageSent}
              onChange={(event) => {
                if(event.target.checked) void confirmRegistrationMessage();
                else setMessageSent(false);
              }}
            />

            <span>

              {messageSent
                ? "Gönderim personel tarafından onaylandı ✓"
                : whatsappOpened
                  ? "WhatsApp'ta gönderdiğimi onaylıyorum"
                  : "WhatsApp gönderiminden sonra doğrulayın"}

            </span>

          </label>

        </div>

      </section> : !pendingRegistration && step===3 ? <p role="alert">Onay mesajı için kayıtlı program ve ödeme bilgilerini kontrol edip sayfayı yenileyin.</p> : null}

      {/*
       * =====================================================
       * SON İŞLEM
       * =====================================================
       */}

      {step===3 && periodOverview}
      {pendingRegistration && <section className="finalPanel">

        <div>

          <small>
            SON KONTROL
          </small>

          <h3>
            Kesin kaydı oluştur
          </h3>

          <p>
            Kaydet butonu yalnızca taslağı saklar. Kesin kayıt butonu öğrenciyi aktif kayda, gruba ve gerçek katılım planına aktarır.
          </p>

        </div>

        <div style={{ display: "grid", gap: 8, margin: "14px 0" }}>
          <strong>Onay sonrası tek WhatsApp mesajı hazırlanır. Gönderim ayrıca yapılır.</strong>
          <div
            className={
              !requiresManagerApproval || customApprovalApproved
                ? "requirementOk"
                : customApprovalRejected
                  ? "requirementMissing"
                  : "requirementApproval"
            }
          >
            <strong>
              {!requiresManagerApproval
                ? `✓ ${lessonCount} ders standart kayıt paketidir`
                : customApprovalApproved
                  ? `✓ Yönetici onayı alındı · ${lessonCount} ders`
                  : customApprovalPending
                    ? `Yönetici onayı bekleniyor · ${lessonCount} ders`
                    : customApprovalRejected
                      ? `${lessonCount} ders talebi reddedildi · Düzenleyip yeniden gönderebilirsiniz`
                      : `${lessonCount} ders standart paket dışıdır · Yönetici onayı gerekir`}
            </strong>
          </div>
        </div>

        <div id="registration-review" style={{scrollMarginTop:140}}/>
        <RegistrationFinalActions requiresManagerApproval={requiresManagerApproval} customApprovalApproved={customApprovalApproved} customApprovalPending={customApprovalPending} customApprovalRejected={customApprovalRejected} messageSent={messageSent} rulesAccepted={Boolean(consent?.rules_accepted)} hasActiveEnrollment={Boolean(activeEnrollment)}/>
      </section>}
      {step<3 && <div className="flowFooter"><SaveDraftButton/><button type="button" onClick={()=>go(step+1)}>{["Ödemeye geç","Kontrole geç","Son kontrole geç"][step]} <Icon name="arrow" size={16}/></button></div>}
      {step===3 && !pendingRegistration && <SaveDraftButton/>}
      {step===3 && !pendingRegistration && <a href={"/ogrenciler/"+student.id+"?from=registration"}>Öğrenci dosyasını aç</a>}

    </form>
  );
}
