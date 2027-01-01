"use client";

import { packageMatchesCourse } from "@/lib/registrations/course-type";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/dates/display";
import Link from "next/link";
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

        {!hasActiveEnrollment ? <p role="status" style={{ padding: "12px 16px", borderRadius: 12, background: "#fff7ed", color: "#9a3412" }}>
          Kesin kayıt henüz tamamlanmadı. Mesajı göndermek veya taslağı kaydetmek kaydı aktifleştirmez.
          “Kaydı Tamamla ve Öğrenciye Aktar” işlemi başarıyla bittiğinde öğrenci otomatik aktif olur.
        </p> : null}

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
                : !rulesAccepted || !messageSent)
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
                  : !messageSent
                    ? "Önce WhatsApp Mesajını Gönderin"
                    : "Kaydı Tamamla ve Öğrenciye Aktar"}

          </button>

        </div>
</>;
}

export default function RegistrationWizard({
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
      draft?.draft_data ||
      {}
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

  /*
   * Mesaj şablonu Ayarlar / Hazır Mesajlar merkezinden değiştiğinde
   * eski taslak metin yeni şablonun önüne geçmesin.
   * Eski kayıt mesajı başlığını taşımayan taslaklar güvenli biçimde
   * yeniden merkezi şablondan üretilir.
   */
  const pendingRegistration = !activeEnrollment && student.status !== "active";
  const selfApplicant = consent?.registration_for === "adult" ||
    (!consent?.registration_for && !student.guardian_name && !student.guardian_phone);
  const obsoleteCopy = (text:string) =>
    (pendingRegistration && /tamamlanmıştır|tamamlandı|tamamlanmış bulunmaktadır/i.test(text)) ||
    (selfApplicant && /Velimiz/i.test(text));

  const savedMessageDraft =
    String(
      draft?.message_draft ||
        ""
    ).trim();

  const draftUsesCurrentRegistrationTemplate =
    !obsoleteCopy(savedMessageDraft) && savedMessageDraft.includes(
      "SPRİNT YÜZME OKULU | KAYIT BİLGİLENDİRMESİ"
    );

  const [
    message,
    setMessage,
  ] =
    useState(
      draftUsesCurrentRegistrationTemplate
        ? savedMessageDraft
        : (confirmedMessageBody && !obsoleteCopy(confirmedMessageBody) ? confirmedMessageBody : "")
    );

  const [
    copied,
    setCopied,
  ] =
    useState(false);


  const messageInteractionId = useRef<string | null>(null);
  const [confirmedInSession, setConfirmedInSession] = useState<string | null>(null);
  const [messageSaving, setMessageSaving] = useState(false);
  const [messageSaveFeedback, setMessageSaveFeedback] = useState("");
  async function recordRegistrationMessage(confirmed: boolean) {
    if (!messageInteractionId.current) messageInteractionId.current = crypto.randomUUID();
    const response = await fetch("/api/whatsapp-interactions", {
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({studentId:student.id,recipient:student.guardian_phone || student.phone,
        message:message || generatedMessage,sourcePath:`/kayit-tamamlama/${student.id}`,
        queueEvent:confirmed ? "confirmed" : "opened",interactionId:messageInteractionId.current,
        templateKey:"registration",templateTitle:"Kayıt bilgilendirmesi"}),
    });
    const result=await response.json();
    if (!response.ok || !result.ok || result.skipped) throw new Error(result.message || "Mesaj durumu kaydedilemedi. Tekrar deneyin.");
  }
  async function confirmRegistrationMessage() {
    if (messageSaving || !whatsappOpened) return;
    setMessageSaving(true);setMessageSaveFeedback("");
    try { await recordRegistrationMessage(true);setConfirmedInSession(message || generatedMessage);setMessageSent(true);setMessageSaveFeedback("Gönderim onayınız kaydedildi. Kesin kaydı tamamlamak için son işlem düğmesini kullanın."); }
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

  const initialWhatsappOpened =
    Boolean(confirmedMessageAt) || (draftUsesCurrentRegistrationTemplate &&
    draftData.whatsapp_opened === true);

  const [
    rawMessageSent,
    setMessageSent,
  ] =
    useState(
      Boolean(
        confirmedMessageAt || (draft?.message_sent &&
        initialWhatsappOpened)
      )
    );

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
    selectedBranch?.location_url ||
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

  const variables =
    useMemo(
      () => ({
        veli_adi:
          selfApplicant ? student.first_name + " " + student.last_name : student.guardian_name || "Değerli Velimiz",

        ogrenci_adi:
          `${student.first_name} ${student.last_name}`,

        ogrenci_no:
          student.student_number ||
          "Kayıt tamamlandığında oluşturulacak",

        sube:
          selectedBranch?.name ||
          "—",

        kurs_turu:
          selectedGroup?.course_type ||
          "—",

        grup:
          selectedGroup?.name ||
          "—",

        gunler:
          weekdays
            .map(
              (day) =>
                dayNames[day]
            )
            .join(
              " - "
            ) ||
          "—",

        saat:
          timeText,

        paket:
          selectedPackage
            ? packageDisplay(selectedPackage.name, Number(selectedPackage.lesson_count))
            : "Özel Ders Sayısı",

        ders_sayisi:
          String(
            lessonCount
          ),

        baslangic:
          formatDate(
            startDate
          ),

        bitis:
          formatDate(
            endDate
          ),

        vade_tarihi:
          formatDate(
            paymentDueDate
          ),

        egitmen:
          selectedCoach?.full_name ||
          "Sprint Yüzme Okulu Antrenörü",

        /*
         * Şimdilik branches.material_list kullanılır.
         *
         * İleride tek kaynak Malzemeler modülü olacaktır.
         */

        malzemeler:
          selectedBranch?.material_list ||
          "Ders için gerekli malzeme bilgileri şubeniz tarafından paylaşılacaktır.",

        konum:
          locationUrl,

        telefon:
          selectedBranch?.contact_phone ||
          "+90 (551) 896 83 19",
      }),

      [
        student,
        selfApplicant,
        selectedBranch,
        selectedGroup,
        selectedPackage,
        selectedCoach,
        weekdays,
        timeText,
        lessonCount,
        startDate,
        endDate,
        paymentDueDate,
        locationUrl,
      ]
    );

  /*
   * ==========================================================
   * MESAJ
   * ==========================================================
   */

  const professionalTemplate = `*SPRİNT YÜZME OKULU | KAYIT BİLGİLENDİRMESİ*

Değerli Velimiz,

*{{ogrenci_adi}}* adına yüzme okulumuzdaki kayıt işlemleri *başarıyla tamamlanmıştır.* Aramıza hoş geldiniz.

_Kurs başlangıcınız ve kayıt bilgileriniz aşağıda yer almaktadır._

*KURS BİLGİLERİ*
• Öğrenci No: *{{ogrenci_no}}*
• Şube: *{{sube}}*
• Kurs: *{{kurs_turu}}*
• Grup: *{{grup}}*
• Günler: *{{gunler}}*
• Saat: *{{saat}}*
• Paket: *{{paket}}*
• Ders Sayısı: *{{ders_sayisi}}*

*EĞİTİM TARİHLERİ*
• Başlangıç Tarihi: *{{baslangic}}*
• Planlanan Bitiş Tarihi: *{{bitis}}*

*ÖDEME BİLGİSİ*
• Ödeme Vade Tarihi: *{{vade_tarihi}}*

*DERS İÇİN GEREKLİ MALZEMELER*
• *Sprint Yüzme Bonesi* — Öğrencimize yüzme okulumuz tarafından _hediye edilmektedir._
• *Yüzücü Gözlüğü* — Kendi gözlüğünüzü kullanabilir veya yüzme okulumuzdan temin edebilirsiniz.
• *Yüzme Kıyafeti* — Mayo, bikini, yüzme şortu veya haşema kullanılabilir.
• *Terlik* — Havuz alanında kullanılmak üzere kaymaz tabanlı terlik önerilmektedir.
• *Havlu ve Kişisel Malzemeler* — Havlu ve ihtiyaç duyulan kişisel bakım malzemeleri getirilebilir.

*ÖNEMLİ HATIRLATMA*
Ders başlangıç saatinden *en az 15 dakika önce* tesiste hazır bulunmanızı rica ederiz.

_Bu sayede öğrencimizin hazırlanma ve havuza giriş süreci ders süresini etkilemeden tamamlanabilir._

*İLETİŞİM*
*{{telefon}}*

*KONUM*
{{konum}}

Yeni eğitim dönemimizin öğrencimiz için keyifli, verimli ve başarılı geçmesini dileriz.

*SPRİNT YÜZME OKULU*
_Antalya'nın En Köklü Yüzme Okulu_`

  /*
   * message_templates içindeki registration_completed kaydı varsa
   * ana kaynak odur. Böylece ileride Hazır Mesajlar / Ayarlar modülünden
   * metni değiştirdiğimizde bu ekrana yeniden kod yazmak gerekmez.
   * Kayıt yoksa yukarıdaki güvenli varsayılan şablon kullanılır.
   */
  const activeMessageTemplate =
    template?.trim()
      ? template
      : professionalTemplate;

  const opening = selfApplicant ? "Sayın *{{ogrenci_adi}}*," : "Değerli Velimiz,";
  const planIntro = selfApplicant
    ? "Ön kaydınızı aldık. Aşağıdaki ders planını kontrol edip uygunluğunuzu bize iletebilir misiniz?"
    : "*{{ogrenci_adi}}* için ön kaydınızı aldık. Aşağıdaki ders planını kontrol edip uygunluğunuzu bize iletebilir misiniz?";
  const pendingTemplate = professionalTemplate.slice(0,professionalTemplate.indexOf("Değerli Velimiz,")) +
    opening + "\n\n" + planIntro +
    "\n\n_Kesin kayıt ve ders tarihleri kayıt ekibimizin onayıyla netleşir._\n\n" +
    professionalTemplate.slice(professionalTemplate.indexOf("*KURS BİLGİLERİ*"))
      .replace("*EĞİTİM TARİHLERİ*","*PLANLANAN EĞİTİM TARİHLERİ*")
      .replace("• Ödeme Vade Tarihi", "• Planlanan ödeme tarihi");
  const registrationText = pendingRegistration ? pendingTemplate : activeMessageTemplate;
  const generatedMessage = fillTemplate(
    selfApplicant ? registrationText
      .replace(/Değerli Velimiz/gi,"Sayın *{{ogrenci_adi}}*")
      .replace("*{{ogrenci_adi}}* adına yüzme okulumuzdaki kayıt işlemleri","Yüzme okulumuzdaki kayıt işlemleriniz")
      .replace("{{ogrenci_adi}} adına Sprint Yüzme Okulu","Sprint Yüzme Okulu")
      .replace(/Öğrencimize/g,"Size").replace(/öğrencimizin hazırlanma/g,"hazırlanma")
      .replace(/öğrencimiz için/g,"sizin için") : registrationText,
    variables
  );

  /*
   * ==========================================================
   * WHATSAPP
   * ==========================================================
   */

  const whatsappPhone =
    normalizeWhatsAppPhone(
      student.guardian_phone ||
        student.phone ||
        ""
    );

  const whatsappUrl =
    `https://wa.me/${whatsappPhone}` +
    `?text=${encodeURIComponent(
      message ||
        generatedMessage
    )}`;

  /*
   * ==========================================================
   * SCROLL
   * ==========================================================
   */

  function scrollTo(
    ref: RefObject<
      HTMLElement | null
    >
  ) {
    ref.current
      ?.scrollIntoView({
        behavior:
          "smooth",

        block:
          "start",
      });
  }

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
  const [reuseKey,setReuseKey]=useState("");
  const previousRegistrationPlan=useRef(registrationPlanKey);
  useEffect(()=>{
    if(previousRegistrationPlan.current === registrationPlanKey)return;
    previousRegistrationPlan.current=registrationPlanKey;
    setReuseKey("");setMessage("");setMessageSent(false);setWhatsappOpened(false);setConfirmedInSession(null);messageInteractionId.current=null;
  },[registrationPlanKey]);

  const planLines=(body:string)=>body.split("\n").filter(line=>/^• (Öğrenci No|Şube|Kurs|Grup|Günler|Saat|Paket|Ders Sayısı|Başlangıç Tarihi|Planlanan Bitiş Tarihi|Ödeme Vade Tarihi|Planlanan ödeme tarihi):/.test(line)).map(line=>line.replace(/^(• Paket: .+) \((\d+) Ders\)\*$/, "$1 · $2 Ders*").replace("Planlanan ödeme tarihi:","Ödeme Vade Tarihi:").trim());
  const currentLines=planLines(generatedMessage);
  const compatible=Boolean(confirmedMessageAt && confirmedMessageBody && pendingRegistration && currentLines.length===11 && JSON.stringify(currentLines)===JSON.stringify(planLines(confirmedMessageBody)));
  const reused=compatible && reuseKey===registrationPlanKey && !message;
  const messageSent = rawMessageSent && (!pendingRegistration || !confirmedMessageBody || Boolean(confirmedInSession) || compatible) && (reused || (!obsoleteCopy(message || generatedMessage) && ((confirmedInSession || confirmedMessageBody) ? (message || generatedMessage) === (confirmedInSession || confirmedMessageBody) : true)));

  useEffect(()=>{
    if(pendingRegistration && message && !confirmedInSession && message===confirmedMessageBody && !compatible){
      setMessage("");setMessageSent(false);setWhatsappOpened(false);
    }
  },[pendingRegistration,message,confirmedInSession,confirmedMessageBody,compatible]);

  const periodOverview = (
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
      action={
        completeRegistration
      }
      className="registrationShell"
    >
      {pendingRegistration && <section role="status" style={{gridColumn:"1/-1",background:"#eef6ff",color:"#092958",padding:16,borderRadius:16,borderLeft:"4px solid #ff881b"}}>
        <strong>Ön kayıt · Kesin onay bekliyor</strong>
        <p>{messageSent ? "Gönderim teyit edildi. Son kontrolde kaydı tamamlayın." : confirmedMessageAt ? "Önceki gönderim kaydı bulundu. Tarih, grup ve paketi kontrol edin." : "Mesaj gönderimi ve kesin kayıt ayrı adımlardır."}</p>
        {confirmedMessageBody && <details><summary>Önceki mesajı incele</summary><div style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{confirmedMessageBody}</div></details>}
        {compatible && !messageSent && !message && <button type="button" onClick={()=>{setReuseKey(registrationPlanKey);setWhatsappOpened(true);setMessageSent(true)}}>Plan aynı · Önceki gönderimi kullan</button>}
        {messageSent && <a href="#registration-review">Son kontrole git →</a>}
      </section> 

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
        value={reused ? confirmedMessageBody || "" :
          message ||
          generatedMessage
        }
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

      <div className="stickyCommandBar">

        <div className="commandTabs">

          <button
            type="button"
            onClick={() =>
              scrollTo(
                planRef
              )
            }
          >
            Kayıt Planı
          </button>

          <button
            type="button"
            onClick={() =>
              scrollTo(
                paymentRef
              )
            }
          >
            Ödeme & Vade
          </button>

          <button
            type="button"
            onClick={() =>
              scrollTo(
                consentRef
              )
            }
          >
            Sağlık & Kurallar
          </button>

          {student.status !== "active" ? (
            <button
              type="button"
              onClick={() => scrollTo(notesRef)}
            >
              Notlar
            </button>
          ) : null}

          <button
            type="button"
            onClick={() =>
              scrollTo(
                messageRef
              )
            }
          >
            WhatsApp
          </button>

        </div>

        <SaveDraftButton />

      </div>
      {periodOverview}
      {plannedSessions.length > 0 && (
        <details style={{gridColumn:"1 / -1",minWidth:0,marginBlock:12,padding:14,border:"1px solid #cedff2",borderRadius:14,background:"white",color:"#102951"}}>
          <summary style={{cursor:"pointer",fontWeight:700}}>Ders takvimi · {plannedSessions.length} seans</summary>
          <p>Tesis iptalleri ve telafiler bu tahmini takvime dahil değildir.</p>
          <ol style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,138px),1fr))",gap:8,padding:0,listStyle:"none"}}>
            {plannedSessions.map((date,i) => <li key={date} style={{borderRadius:10,padding:10,background:i===0 || i===plannedSessions.length-1?"#def7f2":"#eff5fc"}}>
              {i+1}. ders · {new Date(date+"T12:00:00").toLocaleDateString("tr-TR",{weekday:"short"})}
              <div style={{fontWeight:700}}>{formatNumericDate(date)}</div><small>{hoursForDay(new Date(date+"T12:00:00").getDay())}</small>
            </li>)}
          </ol>
        </details>
      )}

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
              Şube, Grup, Paket ve Takvim
            </h2>

            <span>
              Seçimler birbirine bağlı çalışır ve bitiş tarihi otomatik hesaplanır.
            </span>

          </div>

        </div>

        <div className="formGrid">

          <label>

            <span>
              Doğum Tarihi
            </span>

            <input
              value={formatNumericDate(student.birth_date)}
              readOnly
              aria-label="Ön kayıt formundan gelen doğum tarihi"
            />

            <small className="fieldHint">
              Ön kayıt formundan otomatik aktarılmıştır.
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
              value={groupId}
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
                    {group.name}
                  </option>
                )
              )}

            </select>

          </label>

          <label>

            <span>
              Kurs Türü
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

          <div style={{gridColumn:"1 / -1"}}>
            {!compatiblePackages.length ? <p role="status">Bu kurs türüne uygun aktif paket tanımlı değil. Paketler sayfasından paket ekleyebilir veya aşağıdaki seçeneği açarak mevcut bir paketi bilinçli olarak seçebilirsiniz.</p> : null}
            <label><input type="checkbox" name="allow_cross_course_package" checked={showOtherPackages} onChange={event=>{setShowOtherPackages(event.target.checked);if(!event.target.checked && !compatiblePackages.some(p=>p.id === packageId))setPackageId("");}}/> Diğer kurs türü paketlerini de göster · seçtiğim paketin ders ve ücretini kontrol ettim</label>
          </div>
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

          <label>

            <span>
              Ders Sayısı
            </span>

            <input
              type="number"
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
            />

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

          </label>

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
              Başlangıç Tarihi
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
              Planlanan Bitiş
            </span>

            <input
              value={
                formatNumericDate(endDate)
              }
              readOnly
            />

          </label>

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

        <div className="dayPicker">

          <span>
            Öğrencinin gerçekten katılacağı günler
          </span>

          <div>

            {Object.entries(
              dayNames
            ).map(
              ([
                value,
                label,
              ]) => {
                const day =
                  Number(
                    value
                  );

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

                    {label}

                  </label>
                );
              }
            )}

          </div>

        </div>

        {/*
         * ---------------------------------------------------
         * ÖZET
         * ---------------------------------------------------
         */}

        <div className="summaryStrip">

          <div>

            <small>
              Başlangıç
            </small>

            <strong>
              {formatDate(
                startDate
              )}
            </strong>

          </div>

          <div>

            <small>
              Bitiş
            </small>

            <strong>
              {formatDate(
                endDate
              )}
            </strong>

          </div>

          <div>

            <small>
              Haftalık
            </small>

            <strong>
              {weekdays.length} Gün
            </strong>

          </div>

          <div>

            <small>
              Ders Hakkı
            </small>

            <strong>
              {lessonCount}
            </strong>

          </div>

        </div>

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
              Ödemeler Modülü ile Tek Vade Sistemi
            </h2>

            <span>
              Normal ödeme vadesi kurs başlangıç tarihidir. Farklı tarih girerseniz seçtiğiniz tarih korunur.
            </span>

          </div>

          <Link
            className="sectionLink"
            href={
              `/ogrenciler/${student.id}?payment=plan`
            }
          >
            Ödeme Al / Plan Hazırla

            <Icon
              name="arrow"
              size={16}
            />
          </Link>

        </div>

        <div className="paymentOverview">

          {/*
           * -------------------------------------------------
           * ÖDEME DURUMU
           * -------------------------------------------------
           */}

          <div
            className={
              `statusPanel ${
                paymentStatus ===
                "Ödendi"
                  ? "paid"

                  : dueReminder
                    ? "late"

                    : "pending"
              }`
            }
          >

            <small>
              Ödeme Durumu
            </small>

            <strong>
              {paymentStatus}
            </strong>

            <span>

              {packagePrice > 0
                ? `${money(
                    totalPaid
                  )} ödendi · ${money(
                    remainingPayment
                  )} kalan`

                : "Paket fiyatı seçildiğinde bakiye hesaplanır."}

            </span>

          </div>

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
              Sağlık Beyanı ve Kurallar
            </h2>

            <span>
              Bu bilgiler tekrar işaretlenmez; ön kayıt elektronik kabul kaydından otomatik okunur.
            </span>

          </div>

          <Link
            className="sectionLink"
            href={
              `/on-kayitlar?student=${student.id}`
            }
          >
            Orijinal Ön Kayıt

            <Icon
              name="arrow"
              size={16}
            />
          </Link>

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
                consent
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
                {consent
                  ? "Beyan Kayıtlı"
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
              Malzemeler Modülüne Hazır
            </h2>

            <span>
              Ürün, fiyat, stok, hediye ve teslim bilgisi ileride Malzemeler modülünden otomatik çekilecek.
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
              Mevcut malzeme teslimi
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
              Tarihli Öğrenci Notları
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

      <section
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
              {pendingRegistration ? "Ön Kayıt ve Ders Planı Mesajı" : "Kayıt Tamamlandı Mesajı"}
            </h2>

            <span>
              Seçili şubenin konum bilgisi mesaj içerisine otomatik olarak eklenir.
            </span>

          </div>

          <button
            type="button"
            className="sectionLink buttonLink"
            onClick={() =>
              setMessage(
                generatedMessage
              )
            }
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

              {selectedBranch?.location_url
                ? "Şube konum bağlantısını aç"

                : "Şube özel konumu yok · İletişim sayfası kullanılacak"}

            </a>

          </div>

        </div>

        {/*
         * ---------------------------------------------------
         * MESAJ
         * ---------------------------------------------------
         */}

        <textarea
          className="messageTextarea"
          value={
            message ||
            generatedMessage
          }
          onChange={(
            event
          ) =>
            setMessage(
              event.target.value
            )
          }
          rows={18}
        />

        <div className="messageActions">

          <button
            type="button"
            onClick={
              copyMessage
            }
          >

            {copied
              ? "Kopyalandı ✓"
              : "Metni Kopyala"}

          </button>

          <a
            href={
              whatsappUrl
            }
            target="_blank"
            rel="noreferrer"
            onClick={(event) => {
              if (whatsappOpening || messageSaving) { event.preventDefault(); return; }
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
              setWhatsappOpened(true);
              messageInteractionId.current = crypto.randomUUID();
              void recordRegistrationMessage(false).catch(() => setMessageSaveFeedback("WhatsApp açıldı; açılış kaydı kaydedilemedi. Gönderimden sonra onaylayın."));

              window.setTimeout(() => {
                setWhatsappOpening(false);
              }, 700);
            }}
          >

            <Icon
              name={whatsappOpened ? "check" : "whatsapp"}
              size={18}
            />

            {whatsappOpening
              ? "WhatsApp Açılıyor..."
              : whatsappOpened
                ? "WhatsApp Açıldı ✓"
                : "WhatsApp'ta Aç"}

          </a>

          {messageSaveFeedback && <p role="status">{messageSaveFeedback}</p>}
          <label className="sentCheck">

            <input
              type="checkbox"
              name="message_sent"
              checked={
                messageSent
              }
              disabled={!whatsappOpened || messageSaving}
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
                  : "Önce WhatsApp'ta Aç butonuna basın"}

            </span>

          </label>

        </div>

      </section>

      {/*
       * =====================================================
       * SON İŞLEM
       * =====================================================
       */}

      {periodOverview}
      <section className="finalPanel">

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
          <div className={messageSent ? "requirementOk" : "requirementMissing"}>
            <strong>{messageSent ? "✓ WhatsApp bilgilendirmesi gönderildi" : "WhatsApp bilgilendirmesi bekleniyor"}</strong>
          </div>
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

      </section>

    </form>
  );
}
