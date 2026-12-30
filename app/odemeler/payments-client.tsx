"use client";
import { useListWindow } from "../components/list-window";

import { isCollectedPayment } from "@/lib/guardian/payment-summary";
import { cashStatusLabel, paymentMethodLabel } from "@/lib/guardian/payment-display";
import { Icons as SprintIcons } from "@/app/components/dashboard-icons";
import { renderSprintMessage } from "@/lib/messaging/sprint-message-catalog";

import { reviewCollection } from "@/lib/payments/collection-review";

import { formatDisplayDate, formatDisplayDateTime } from "@/lib/dates/display";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import {
  createStudentPayment,
  updatePaymentDueDate,
} from "./actions";

export type PaymentRecord = {
  id: string;
  student_id: string;
  enrollment_id: string | null;
  amount: number;
  currency: string;
  payment_method: string | null;
  payment_status: string | null;
  description: string | null;
  received_by: string | null;
  received_at: string | null;
  cash_handover_status: string | null;
  cash_handover_requested_at: string | null;
  cash_handover_approved_by: string | null;
  cash_handover_approved_at: string | null;
  cancellation_reason: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string | null;
  due_date?: string | null;
};

export type PaymentStudent = {
  id: string;
  student_number: string | null;
  ageText?: string;
  first_name: string;
  last_name: string;
  status: string | null;

  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  contact_phone: string | null;

  is_adult: boolean;

  branch_id: string | null;
  branch_name: string | null;

  group_id: string | null;
  group_name: string | null;

  course_type: string | null;

  enrollment_id: string | null;

  package_id: string | null;
  package_name: string | null;

  package_price: number;

  total_paid: number;
  remaining_payment: number;

  start_date: string | null;
  end_date: string | null;

  total_lessons: number;
  used_lessons: number;
  remaining_lessons: number;
  normal_remaining: number;
  normal_end_date: string | null;
  compensation_remaining: number;
  makeup_dates: string[];
  other_period_dates?: string[];
  completed_makeups: number;
  renewal_planned: boolean;
  extra_debt: number;
  renewal_balance: {price:number; paid:number; remaining:number} | null;
  renewal_start: string | null;

  due_date: string | null;

  last_payment_at: string | null;
  last_payment_method: string | null;

  payments: PaymentRecord[];
};

type Props = {
  referenceDay: string;
  invoiceLabels?: Record<string,string>;
  students: PaymentStudent[];
  payments: PaymentRecord[];
  currentProfileId: string;
  messageBodies?: Record<string, string>;
  initialStudentId?: string | null;
  initialAction?: "payment" | "due" | null;
};

const quickFilters = ["all", "three_lessons", "two_lessons", "one_lesson", "finished", "ending_week", "renew_week", "payment_week", "renew_and_payment", "outstanding", "no_payment", "partial", "paid", "latest_payment", "cash_pending"] as const;
type QuickFilter = typeof quickFilters[number];

function paymentFilter(value: string | null): QuickFilter {
  return quickFilters.find(item => item === value) ?? "all";
}

function filterUrl(current: string, key: QuickFilter) {
  const url = new URL(current);
  if (key === "all") url.searchParams.delete("filtre");
  else url.searchParams.set("filtre", key);
  return url.pathname + url.search + url.hash;
}

type MessageType =
  | "smart"
  | "payment_reminder"
  | "payment_due"
  | "payment_overdue"
  | "renewal"
  | "renewal_payment"
  | "period_summary"
  | "payment_received";

type PaymentMethod =
  | "cash"
  | "card"
  | "bank_transfer"
  | "eft"
  | "other";

type PaymentIconName =
  | "users"
  | "clock"
  | "calendar"
  | "refresh"
  | "wallet"
  | "alert"
  | "split"
  | "check"
  | "history"
  | "cash"
  | "message"
  | "file"
  | "card"
  | "bank"
  | "spark";

function PaymentIcon({ name }: { name: PaymentIconName }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "users":
      return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
    case "clock":
      return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
    case "calendar":
      return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>;
    case "refresh":
      return <svg {...common}><path d="M20 7h-5V2"/><path d="M20 7a8 8 0 1 0 1 7"/></svg>;
    case "wallet":
      return <svg {...common}><path d="M3 7a3 3 0 0 1 3-3h12a2 2 0 0 1 2 2v14H6a3 3 0 0 1-3-3z"/><path d="M3 8h17"/><path d="M15 13h5v4h-5a2 2 0 0 1 0-4z"/></svg>;
    case "alert":
      return <svg {...common}><path d="M10.3 3.4 2.5 17a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.4a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>;
    case "split":
      return <svg {...common}><path d="M8 3v4a5 5 0 0 0 5 5h7"/><path d="m17 9 3 3-3 3"/><path d="M8 21v-4a5 5 0 0 1 5-5"/></svg>;
    case "check":
      return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></svg>;
    case "history":
      return <svg {...common}><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>;
    case "cash":
      return <svg {...common}><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 9H5v2M17 15h2v-2"/></svg>;
    case "message":
      return <svg {...common}><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/><path d="M8 9h8M8 13h5"/></svg>;
    case "file":
      return <svg {...common}><path d="M6 2h8l4 4v16H6z"/><path d="M14 2v5h5"/><path d="M9 12h6M9 16h6"/></svg>;
    case "card":
      return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/></svg>;
    case "bank":
      return <svg {...common}><path d="M3 10h18L12 4z"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/></svg>;
    case "spark":
      return <svg {...common}><path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>;
  }
}

function numberValue(value: unknown) {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

const amountFormat = new Intl.NumberFormat("tr-TR", {minimumFractionDigits:0,maximumFractionDigits:2});
function money(value: unknown) {
  return "₺"+amountFormat.format(numberValue(value));
}

function dateValue(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value?: string | null) {
  const date = dateValue(value);
  if (!date) return "—";

  return formatDisplayDate(date);
}

function formatDateTime(value?: string | null) {
  const date = dateValue(value);
  if (!date) return "—";

  return formatDisplayDateTime(date);
}

const localCalendar = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"});
function startOfToday(day=localCalendar.format(new Date())) {
  return new Date(day+"T00:00:00+03:00");
}
function endOfToday(day=localCalendar.format(new Date())) {
  return new Date(day+"T23:59:59.999+03:00");
}
function endOfNextSevenDays() {
  return new Date(endOfToday().getTime()+7*86400000);
}

function isBetween(
  value: string | null | undefined,
  start: Date,
  end: Date
) {
  const date = dateValue(value);
  if (!date) return false;

  return (
    date.getTime() >= start.getTime() &&
    date.getTime() <= end.getTime()
  );
}

function isPast(value?: string | null) {
  const date = dateValue(value);
  if (!date) return false;

  return date.getTime() < startOfToday().getTime();
}

function normalizePhone(value?: string | null) {
  if (!value) return "";

  let phone = value.replace(/\D/g, "");

  if (phone.startsWith("0") && phone.length === 11) {
    phone = "90" + phone.slice(1);
  }

  if (phone.length === 10 && phone.startsWith("5")) {
    phone = "90" + phone;
  }

  return phone;
}

function studentName(student: PaymentStudent) {
  return `${student.first_name} ${student.last_name}`.trim();
}

function renewalSoon(student: PaymentStudent) {
  if (student.renewal_planned || !student.enrollment_id || student.status === "passive") return false;
  if (student.remaining_lessons <= 3) return true;

  return isBetween(
    student.end_date,
    startOfToday(),
    endOfNextSevenDays()
  );
}

function paymentDueThisWeek(student: PaymentStudent) {
  if (student.remaining_payment <= 0) return false;

  return isBetween(
    student.due_date,
    startOfToday(),
    endOfNextSevenDays()
  );
}

function suggestedMessage(
  student: PaymentStudent
): MessageType {
  if (student.renewal_planned || student.extra_debt > 0 || !student.enrollment_id) return "period_summary";
  const renewal = renewalSoon(student);
  const hasDebt = student.remaining_payment > 0;

  if (renewal && hasDebt) return "renewal_payment";

  if (
    hasDebt &&
    student.due_date &&
    isPast(student.due_date)
  ) {
    return "payment_overdue";
  }

  if (hasDebt && paymentDueThisWeek(student)) {
    return "payment_due";
  }

  if (renewal) return "renewal";
  if (hasDebt) return "payment_reminder";

  return student.total_paid > 0 && student.package_price > 0 ? "payment_received" : "period_summary";
}

function messageLabel(type: MessageType) {
  switch (type) {
    case "smart":
      return "Akıllı Öneri";
    case "payment_reminder":
      return "Ödeme Hatırlatma";
    case "payment_due":
      return "Ödeme Tarihi Geldi";
    case "payment_overdue":
      return "Gecikmiş Ödeme";
    case "renewal":
      return "Kayıt Yenileme";
    case "renewal_payment":
      return "Kayıt Yenileme + Ödeme";
    case "period_summary": return "Dönem ve ödeme özeti";
    case "payment_received":
      return "Ödeme Alındı";
    default:
      return "Mesaj";
  }
}

function buildMessage(
  student: PaymentStudent,
  requestedType: MessageType,
  messageBodies: Record<string, string>,
) {
  const type =
    requestedType === "smart"
      ? suggestedMessage(student)
      : requestedType;

  const name = studentName(student);
  const next = student.renewal_balance;
  if (type === "period_summary" || (student.renewal_planned && ["renewal", "renewal_payment"].includes(type)) ||
      (type === "payment_received" && (!student.total_paid || !student.package_price || student.remaining_payment > 0)) ||
      (["payment_reminder","payment_due","payment_overdue","renewal_payment"].includes(type) && !student.remaining_payment)) {
    return [
      "*SPRİNT YÜZME KURSU*",
      `Sayın ${student.is_adult ? name : (student.guardian_name || "Velimiz")},`,
      `${name} için dönem ve ödeme özeti`,
      student.enrollment_id ? `Mevcut dönem · Kalan ders ${student.normal_remaining} · Telafi hakkı ${student.compensation_remaining} · Paket bakiyesi ${money(student.remaining_payment)}` : "Aktif dönem bulunmuyor.",
      next ? `Planlanan dönem · Başlangıç ${formatDate(student.renewal_start)} · Tahsil edilen ${money(next.paid)} · ${next.price > 0 ? "Kalan " + money(next.remaining) : "Ücret tanımlanmamış"}` : null,
      student.extra_debt > 0 ? `Ek borç · ${money(student.extra_debt)}` : null,
    ].filter(Boolean).join("\n\n");
  }
  const saved = type === "renewal" ? messageBodies.renewal
    : ["payment_reminder", "payment_due", "payment_overdue"].includes(type) ? messageBodies.payment : undefined;
  if (saved) return renderSprintMessage(saved, {
    ogrenci_adi: name,
    sube: student.branch_name,
    grup: student.group_name,
    kalan_odeme: money(student.remaining_payment),
    vade_tarihi: formatDate(student.due_date),
    kalan_ders: student.remaining_lessons,
    bitis_tarihi: formatDate(student.end_date),
  });


  const greeting = student.is_adult
    ? `Değerli Kursiyerimiz, *${name}*`
    : `Değerli Velimiz,\n*${name}* isimli öğrencimiz`;

  const packageName =
    student.package_name || "Aktif Paket";

  const footer =
    `\n\n☎️ *SPRİNT BİLGİLENDİRME HATTI*\n` +
    `+90 (551) 896 83 19\n\n` +
    `_Bilginize sunar, iyi günler dileriz._\n` +
    `*SPRİNT YÜZME OKULU*`;

  if (type === "renewal_payment") {
    return (
      `*SPRİNT YÜZME OKULU*\n\n` +
      `_*KAYIT YENİLEME VE ÖDEME BİLGİLENDİRMESİ*_\n\n` +
      `${greeting}\n\n` +
      `Kayıt yenileme dönemi yaklaşmaktadır.\n\n` +
      `🏊 *Mevcut Paket:* ${packageName}\n` +
      `⏳ *Kalan Ders:* ${student.remaining_lessons}\n` +
      `📅 *Planlanan Kayıt Bitişi:* ${formatDate(student.end_date)}\n\n` +
      `💰 *Mevcut Dönem Kalan Ödeme:* ${money(
        student.remaining_payment
      )}\n` +
      `Ders planlamasının kesintiye uğramaması için kayıt yenileme ve mevcut dönem ödeme işlemlerinin tamamlanmasını rica ederiz.` +
      footer
    );
  }

  if (type === "renewal") {
    return (
      `*SPRİNT YÜZME OKULU*\n\n` +
      `_*KAYIT YENİLEME BİLGİLENDİRMESİ*_\n\n` +
      `${greeting}\n\n` +
      `Kayıt yenileme dönemi yaklaşmaktadır.\n\n` +
      `🏊 *Mevcut Paket:* ${packageName}\n` +
      `⏳ *Kalan Ders:* ${student.remaining_lessons}\n` +
      `📅 *Planlanan Kayıt Bitişi:* ${formatDate(student.end_date)}\n\n` +
      `Ders programının kesintiye uğramaması için kayıt yenileme işleminizi zamanında tamamlamanızı rica ederiz.` +
      footer
    );
  }

  if (type === "payment_due") {
    return (
      `*SPRİNT YÜZME OKULU*\n\n` +
      `_*ÖDEME TARİHİ HATIRLATMASI*_\n\n` +
      `${greeting}\n\n` +
      `Aktif kurs kaydınıza ait ödeme tarihi gelmiştir.\n\n` +
      `💳 *Aktif Paket:* ${packageName}\n` +
      `💰 *Paket Tutarı:* ${money(student.package_price)}\n` +
      `✅ *Mevcut Dönemde Alınan:* ${money(student.total_paid)}\n` +
      `🔴 *Mevcut Dönem Kalan Ödeme:* ${money(
        student.remaining_payment
      )}\n` +
      `📅 *Ödeme Tarihi:* ${formatDate(student.due_date)}\n\n` +
      `Kalan ödemenin tamamlanmasını rica ederiz.` +
      footer
    );
  }

  if (type === "payment_overdue") {
    return (
      `*SPRİNT YÜZME OKULU*\n\n` +
      `_*GECİKMİŞ ÖDEME BİLGİLENDİRMESİ*_\n\n` +
      `${greeting}\n\n` +
      `Aktif kurs kaydınıza ait ödeme tarihinin geçtiğini hatırlatmak isteriz.\n\n` +
      `💳 *Aktif Paket:* ${packageName}\n` +
      `💰 *Mevcut Dönem Kalan Ödeme:* ${money(
        student.remaining_payment
      )}\n` +
      `📅 *Ödeme Tarihi:* ${formatDate(student.due_date)}\n\n` +
      `Ödeme işleminizin en kısa sürede tamamlanmasını rica ederiz.` +
      footer
    );
  }

  if (type === "payment_received") {
    return (
      `*SPRİNT YÜZME OKULU*\n\n` +
      `_*ÖDEME BİLGİLENDİRMESİ*_\n\n` +
      `${greeting}\n\n` +
      `Aktif kurs kaydınıza ait ödeme işlemi tamamlanmıştır.\n\n` +
      `💳 *Aktif Paket:* ${packageName}\n` +
      `✅ *Toplam Tahsilat:* ${money(student.total_paid)}\n` +
      `🟢 *Kalan Ödeme:* ${money(student.remaining_payment)}\n\n` +
      `Ödemeniz için teşekkür ederiz.` +
      footer
    );
  }

  return (
    `*SPRİNT YÜZME OKULU*\n\n` +
    `_*ÖDEME HATIRLATMASI*_\n\n` +
    `${greeting}\n\n` +
    `Aktif kurs kaydınıza ait ödeme bilgileri aşağıdadır.\n\n` +
    `💳 *Aktif Paket:* ${packageName}\n` +
    `💰 *Paket Tutarı:* ${money(student.package_price)}\n` +
    `✅ *Mevcut Dönemde Alınan:* ${money(student.total_paid)}\n` +
    `🔴 *Mevcut Dönem Kalan Ödeme:* ${money(
      student.remaining_payment
    )}\n\n` +
    `Ödeme planınızla ilgili bilgi almak için bizimle iletişime geçebilirsiniz.` +
    footer
  );
}

export default function PaymentsClient({
  referenceDay,
  invoiceLabels,
  students,
  payments,
  initialStudentId,
  initialAction,
  messageBodies = {},
}: Props) {
  const router = useRouter();
  const initialActionOpened = useRef(false);

  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] =
    useState("all");
  const [showPassive, setShowPassive] =
    useState(false);
  const quickFilter = paymentFilter(useSearchParams()?.get("filtre") ?? null);
  function setQuickFilter(key: QuickFilter) {
    const target = filterUrl(window.location.href, key);
    if (target !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(null, "", target);
    }
  }

  const [selectedStudent, setSelectedStudent] =
    useState<PaymentStudent | null>(null);

  const [messageStudent, setMessageStudent] =
    useState<PaymentStudent | null>(null);

  const [messageType, setMessageType] =
    useState<MessageType>("smart");

  const [messageText, setMessageText] =
    useState("");

  const [historyStudent, setHistoryStudent] =
    useState<PaymentStudent | null>(null);

  const [
    isPaymentPending,
    startPaymentTransition,
  ] = useTransition();

  const [paymentAmount, setPaymentAmount] =
    useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("cash");
  const [
    paymentDescription,
    setPaymentDescription,
  ] = useState("");
  const [paymentMessage, setPaymentMessage] =
    useState("");

  const [dueDateStudent, setDueDateStudent] =
    useState<PaymentStudent | null>(null);
  const [dueDateValue, setDueDateValue] =
    useState("");
  const [dueDateMessage, setDueDateMessage] =
    useState("");
  const [isDueDatePending, startDueDateTransition] =
    useTransition();

  const todayStart = useMemo(()=>startOfToday(referenceDay),[referenceDay]);
  const todayEnd = useMemo(()=>endOfToday(referenceDay),[referenceDay]);
  const monthStart = useMemo(()=>startOfToday(referenceDay.slice(0,7)+"-01"),[referenceDay]);

  const validPayments = useMemo(
    () => payments.filter(isCollectedPayment),
    [payments]
  );

  const activeStudents = useMemo(
    () =>
      students.filter(
        (student) =>
          String(student.status || "")
            .toLocaleLowerCase("tr-TR") === "active"
      ),
    [students]
  );

  const passiveCount = useMemo(
    () =>
      students.filter(
        (student) =>
          String(student.status || "")
            .toLocaleLowerCase("tr-TR") === "passive"
      ).length,
    [students]
  );

  const todayCollection = useMemo(
    () =>
      validPayments
        .filter((payment) =>
          isBetween(
            payment.received_at,
            todayStart,
            todayEnd
          )
        )
        .reduce(
          (sum, payment) =>
            sum + numberValue(payment.amount),
          0
        ),
    [validPayments, todayStart, todayEnd]
  );

  const monthCollection = useMemo(
    () =>
      validPayments
        .filter((payment) =>
          isBetween(
            payment.received_at,
            monthStart,
            todayEnd
          )
        )
        .reduce(
          (sum, payment) =>
            sum + numberValue(payment.amount),
          0
        ),
    [validPayments, monthStart, todayEnd]
  );

  const outstandingStudents = useMemo(
    () => activeStudents.filter(student => numberValue(student.remaining_payment) > 0),
    [activeStudents]
  );
  const outstandingTotal = outstandingStudents.reduce(
    (sum, student) => sum + numberValue(student.remaining_payment), 0
  );

  const unpaidCount = activeStudents.filter(
    (student) =>
      student.package_price > 0 &&
      student.total_paid <= 0
  ).length;

  const partialCount = activeStudents.filter(
    (student) =>
      student.total_paid > 0 &&
      student.remaining_payment > 0
  ).length;

  const paidCount = activeStudents.filter(
    (student) =>
      student.package_price > 0 &&
      student.remaining_payment <= 0
  ).length;

  const cash = useMemo(()=>{
    const byStudent=new Map<string,number>();
    let total=0, today=0, earlier=0, month=0;
    const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"});
    const now=referenceDay;
    for(const p of validPayments){
      if(p.payment_method!=="cash" || !["with_staff","handoff_pending"].includes(p.cash_handover_status||"")) continue;
      const amount=numberValue(p.amount), day=date.format(new Date(p.received_at||p.created_at||0));
      total+=amount;
      byStudent.set(p.student_id,(byStudent.get(p.student_id)||0)+amount);
      if(day===now) today+=amount;
      else if(day.slice(0,7)===now.slice(0,7)) month+=amount;
      else earlier+=amount;
    }
    return {total,today,month,earlier,byStudent};
  },[validPayments,referenceDay]);
  const cashPendingAmount=cash.total;

  const branches = useMemo(() => {
    const map = new Map<string, string>();

    for (const student of students) {
      if (
        student.branch_id &&
        student.branch_name
      ) {
        map.set(
          student.branch_id,
          student.branch_name
        );
      }
    }

    return Array.from(map.entries())
      .map(([id, name]) => ({
        id,
        name,
      }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, "tr")
      );
  }, [students]);

  const filteredStudents = useMemo(() => {
    const query = search
      .trim()
      .toLocaleLowerCase("tr-TR");

    const source = quickFilter === "outstanding" ? outstandingStudents : students;
    let result = source.filter((student) => {
      const status = String(student.status || "")
        .toLocaleLowerCase("tr-TR");

      if (quickFilter!=="cash_pending" && !showPassive && status === "passive") {
        return false;
      }

      const searchable = [
        studentName(student),
        student.student_number,
        student.phone,
        student.guardian_phone,
        student.branch_name,
        student.group_name,
        student.package_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr-TR");

      if (
        query &&
        !searchable.includes(query)
      ) {
        return false;
      }

      if (
        branchFilter !== "all" &&
        student.branch_id !== branchFilter
      ) {
        return false;
      }

      return true;
    });

    switch (quickFilter) {
      case "three_lessons":
        result = result.filter(
          (student) =>
            student.remaining_lessons === 3
        );
        break;

      case "two_lessons":
        result = result.filter(
          (student) =>
            student.remaining_lessons === 2
        );
        break;

      case "one_lesson":
        result = result.filter(
          (student) =>
            student.remaining_lessons === 1
        );
        break;

      case "finished":
        result = result.filter(
          (student) =>
            Boolean(student.enrollment_id) && !student.renewal_planned && student.remaining_lessons <= 0
        );
        break;

      case "ending_week":
      case "renew_week":
        result = result.filter(renewalSoon);
        break;

      case "payment_week":
        result = result.filter(
          paymentDueThisWeek
        );
        break;

      case "renew_and_payment":
        result = result.filter(
          (student) =>
            renewalSoon(student) &&
            student.remaining_payment > 0
        );
        break;


      case "no_payment":
        result = result.filter(
          (student) =>
            student.package_price > 0 &&
            student.total_paid <= 0
        );
        break;

      case "partial":
        result = result.filter(
          (student) =>
            student.total_paid > 0 &&
            student.remaining_payment > 0
        );
        break;

      case "paid":
        result = result.filter(
          (student) =>
            student.package_price > 0 &&
            student.remaining_payment <= 0
        );
        break;

      case "cash_pending":
        result=result.filter(student=>cash.byStudent.has(student.id));
        break;

      case "latest_payment":
        result = result
          .filter(
            (student) =>
              !!student.last_payment_at
          )
          .sort(
            (a, b) =>
              (dateValue(
                b.last_payment_at
              )?.getTime() || 0) -
              (dateValue(
                a.last_payment_at
              )?.getTime() || 0)
          );
        break;
    }

    if (
      quickFilter !== "latest_payment"
    ) {
      result.sort((a, b) =>
        studentName(a).localeCompare(
          studentName(b),
          "tr"
        )
      );
    }

    return result;
  }, [
    students,
    search,
    branchFilter,
    showPassive,
    outstandingStudents,
    cash,
    quickFilter,
  ]);
  const listWindow = useListWindow(filteredStudents);

  function openMessage(
    student: PaymentStudent,
    type: MessageType = "smart"
  ) {
    setMessageStudent(student);
    setMessageType(type);
    setMessageText(
      buildMessage(student, type, messageBodies)
    );
  }

  function changeMessageType(
    type: MessageType
  ) {
    setMessageType(type);

    if (messageStudent) {
      setMessageText(
        buildMessage(
          messageStudent,
          type,
          messageBodies,
        )
      );
    }
  }

  function openWhatsApp() {
    if (!messageStudent) return;

    const phone = normalizePhone(
      messageStudent.contact_phone
    );

    if (!phone) {
      alert(
        "Bu öğrenci için iletişim numarası bulunamadı."
      );
      return;
    }

    const url =
      `https://wa.me/${phone}` +
      `?text=${encodeURIComponent(
        messageText
      )}`;

    window.open(
      url,
      "_blank",
      "noopener,noreferrer"
    );
  }

  const attempt = useRef<{key:string; id:string; locked:boolean} | null>(null);

  function openPaymentModal(
    student: PaymentStudent
  ) {
    if (attempt.current?.locked) return;
    attempt.current = null;
    setSelectedStudent(student);

    setPaymentAmount(
      student.remaining_payment > 0
        ? String(
            student.remaining_payment
          )
        : ""
    );

    setPaymentMethod("cash");
    setPaymentDescription("");
    setPaymentMessage("");
  }

  function openDueDateModal(
    student: PaymentStudent
  ) {
    setDueDateStudent(student);
    setDueDateValue(student.due_date || "");
    setDueDateMessage("");
  }

  useEffect(() => {
    if (!initialStudentId) return;
    if (!initialAction) {
      const target = students.find(item => item.id === initialStudentId);
      setSearch(target?.student_number || (target ? studentName(target) : initialStudentId));
      setShowPassive(target?.status === "passive");
      setQuickFilter("all");
      setBranchFilter("all");
      return;
    }
    if (initialActionOpened.current) return;

    const student = students.find((item) => item.id === initialStudentId);
    if (!student) return;

    initialActionOpened.current = true;
    setSearch(studentName(student));
    if (initialAction === "due") {
      openDueDateModal(student);
    } else {
      openPaymentModal(student);
    }
    router.replace("/odemeler", { scroll: false });
  }, [initialAction, initialStudentId, router, students]);

  function savePaymentDueDate() {
    if (!dueDateStudent?.enrollment_id) {
      setDueDateMessage(
        "Bu öğrenci için aktif kayıt/paket bulunamadı."
      );
      return;
    }

    startDueDateTransition(async () => {
      const result = await updatePaymentDueDate(
        dueDateStudent.enrollment_id!,
        dueDateValue || null
      );

      setDueDateMessage(result.message);

      if (!result.ok) return;

      router.refresh();

      window.setTimeout(() => {
        setDueDateStudent(null);
        setDueDateValue("");
        setDueDateMessage("");
      }, 800);
    });
  }

  function submitPayment() {
    if (!selectedStudent || attempt.current?.locked || isPaymentPending) return;

    if (!selectedStudent.enrollment_id) {
      setPaymentMessage(
        "Bu öğrenci için aktif kayıt/paket bulunamadı."
      );
      return;
    }

    // Number inputs expose a decimal point regardless of display locale.
    const raw = paymentAmount.trim();
    const amount = /^(?:\d+|\d*\.\d{1,2})$/.test(raw) ? Number(raw) : NaN;

    if (
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      setPaymentMessage(
        "Geçerli bir ödeme tutarı giriniz."
      );
      return;
    }

    const review = reviewCollection(amount, selectedStudent.remaining_payment, paymentDescription);
    if (review.error) { setPaymentMessage(review.error); return; }
    if (review.confirmation && !window.confirm(review.confirmation)) return;

    setPaymentMessage("");

    const key = JSON.stringify([selectedStudent.id, selectedStudent.enrollment_id, amount, paymentMethod, paymentDescription]);
    const request = {key, id: attempt.current?.key === key ? attempt.current.id : crypto.randomUUID(), locked:true};
    attempt.current = request;
    startPaymentTransition(async () => {
      try {
      const result =
        await createStudentPayment({
          requestId: request.id,
            expectedBalance: selectedStudent.remaining_payment,
          studentId:
            selectedStudent.id,
          enrollmentId:
            selectedStudent.enrollment_id!,
          amount,
          paymentMethod,
          description:
            paymentDescription || null,
        });

      if (!result.ok) {
        request.locked = false;
        setPaymentMessage(result.message);
        return;
      }

      setPaymentMessage(result.message);

      router.refresh();

      window.setTimeout(() => {
        attempt.current = null;
        setSelectedStudent(null);
        setPaymentAmount("");
        setPaymentDescription("");
        setPaymentMessage("");
      }, 900);
      } catch {
        request.locked = false;
        setPaymentMessage("Ödeme sonucu doğrulanamadı. Kasa kaydını kontrol edin. Tekrar deneyecekseniz bu pencereyi kapatmayın.");
      }
    });
  }

  const quickButtons: {
    key: QuickFilter;
    label: string;
    icon: PaymentIconName;
  }[] = [
    { key: "all", label: "Tümü", icon: "users" },
    { key: "outstanding", label: "Bekleyen Alacak", icon: "clock" },
    {
      key: "three_lessons",
      label: "3 Ders Kalan",
      icon: "clock",
    },
    {
      key: "two_lessons",
      label: "2 Ders Kalan",
      icon: "clock",
    },
    {
      key: "one_lesson",
      label: "1 Ders Kalan",
      icon: "clock",
    },
    {
      key: "ending_week",
      label: "Son Haftaya Girenler",
      icon: "calendar",
    },
    {
      key: "finished",
      label: "Ders Hakkı Biten",
      icon: "alert",
    },
    {
      key: "renew_week",
      label:
        "Bu Hafta Yenileyecek",
      icon: "refresh",
    },
    {
      key: "payment_week",
      label:
        "Bu Hafta Ödeme Yapacak",
      icon: "calendar",
    },
    {
      key: "renew_and_payment",
      label: "Ödeme + Yenileme",
      icon: "wallet",
    },
    {
      key: "no_payment",
      label: "Ödeme Yapmayan",
      icon: "alert",
    },
    {
      key: "partial",
      label: "Kısmi Ödeme",
      icon: "split",
    },
    {
      key: "paid",
      label: "Tam Ödeme",
      icon: "check",
    },
    {
      key: "latest_payment",
      label: "Son Ödeme Yapanlar",
      icon: "history",
    },
    {
      key: "cash_pending",
      label: "Kasa Teslim Bekleyen",
      icon: "cash",
    },
  ];

  return (
    <>
      <section className="paymentSummaryGrid">
        <button
          type="button"
          className="paymentSummaryCard"
          onClick={() =>
            setQuickFilter("all")
          }
        >
          <span>Bu Ay Tahsilat</span>
          <strong>
            {money(monthCollection)}
          </strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard"
          onClick={() =>
            setQuickFilter("all")
          }
        >
          <span>Bugün Tahsilat</span>
          <strong>
            {money(todayCollection)}
          </strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard danger"
          aria-pressed={quickFilter==="outstanding"}
          onClick={() => {
            setSearch("");
            setBranchFilter("all");
            setShowPassive(false);
            setQuickFilter("outstanding");
          }}
        >
          <span>Aktif paket alacağı · {outstandingStudents.length} öğrenci</span>
          <strong>
            {money(outstandingTotal)}
          </strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard"
          onClick={() =>
            setQuickFilter("no_payment")
          }
        >
          <span>Ödeme Yapmayan</span>
          <strong>{unpaidCount}</strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard warning"
          onClick={() =>
            setQuickFilter("partial")
          }
        >
          <span>Kısmi Ödeme</span>
          <strong>{partialCount}</strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard success"
          onClick={() =>
            setQuickFilter("paid")
          }
        >
          <span>Tamamlanan</span>
          <strong>{paidCount}</strong>
        </button>

        <button
          type="button"
          className="paymentSummaryCard warning"
          onClick={() =>
            setQuickFilter(
              "cash_pending"
            )
          }
        >
          <span>
            Kasa Teslim Bekleyen
          </span>
          <strong>
            {money(cashPendingAmount)}
          </strong>
        </button>
      </section>

      <details className="operationCard" open={quickFilter==="cash_pending"}>
          <summary style={{cursor:"pointer"}}>Kasa teslimi · Tüm dönemler · {money(cash.total)}</summary>
          <p>Bugün {money(cash.today)} · Bu ayın önceki günleri {money(cash.month)} · Önceki aylar {money(cash.earlier)}</p>
          <small>Teslim bekleyen nakit, öğrenci borcuna dahil değildir. Pasif kayıtlar da kasa filtresinde görünür.</small>
        </details>
        {quickFilter==="outstanding" && <p role="status">Kısmi ödemeler dahil · {filteredStudents.length} öğrenci · {money(filteredStudents.reduce((sum,s)=>sum+numberValue(s.remaining_payment),0))}</p>}
        <section className="paymentQuickSection">
        <div className="paymentQuickTitle">
          <div>
            <p>HIZLI TAKİP</p>
            <h2>Akıllı Filtreler</h2>
          </div>

          <span>
            {filteredStudents.length} öğrenci
          </span>
        </div>

        <div className="paymentQuickButtons">
          {quickButtons.map(
            (button) => (
              <button
                type="button"
                key={button.key}
                className={
                  quickFilter ===
                  button.key
                    ? "active"
                    : ""
                }
                onClick={() =>
                  setQuickFilter(
                    button.key
                  )
                }
              >
                <span className="paymentQuickIcon">
                  <PaymentIcon name={button.icon} />
                </span>
                <span className="paymentQuickLabel">{button.label}</span>
              </button>
            )
          )}
        </div>
      </section>

      <section className="paymentToolbar">
        <input
          type="search"
          value={search}
          onChange={(event) =>
            setSearch(
              event.target.value
            )
          }
          placeholder="Öğrenci, telefon, öğrenci no, grup veya paket ara..."
        />

        <select
          value={branchFilter}
          onChange={(event) =>
            setBranchFilter(
              event.target.value
            )
          }
        >
          <option value="all">
            Tüm Şubeler
          </option>

          {branches.map(
            (branch) => (
              <option
                key={branch.id}
                value={branch.id}
              >
                {branch.name}
              </option>
            )
          )}
        </select>

        <button
          type="button"
          className={showPassive ? "passiveToggle active" : "passiveToggle"}
          aria-pressed={showPassive}
          onClick={() => setShowPassive((value) => !value)}
        >
          <span className="passiveToggleDot" aria-hidden="true" />
          <span>
            {showPassive
              ? `Pasifler Gösteriliyor (${passiveCount})`
              : `Pasifleri Göster (${passiveCount})`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSearch("");
            setBranchFilter("all");
            setShowPassive(false);
            setQuickFilter("all");
          }}
        >
          Filtreleri Temizle
        </button>
      </section>

      <section className="paymentStudentGrid">
        {listWindow.rows.map(
          (student) => {
            const suggested =
              suggestedMessage(
                student
              );

            const paymentStatus =
              !student.enrollment_id ? "Aktif dönem yok" : student.package_price <= 0
                ? "Paket Ücreti Tanımsız"
                : student.total_paid <= 0
                ? "Ödeme Yapılmadı"
                : student.remaining_payment >
                    0
                ? "Kısmi Ödeme"
                : "Mevcut paket ödendi";

            return (
              <article
                className={
                  String(student.status || "").toLocaleLowerCase("tr-TR") === "passive"
                    ? "paymentStudentCard passiveStudentCard"
                    : "paymentStudentCard"
                }
                key={student.id}
              >
                <div className="paymentCardTop">
                  <div>
                    <p><SprintIcons.users width={19} height={19} aria-hidden="true" />
                      {student.student_number ||
                        "ÖĞRENCİ"}
                    </p>

                    <h3>
                      {studentName(
                        student
                      )} <em className="sprintAge">{student.ageText}</em>
                    </h3>

                    <span>
                      {[student.branch_name && !student.group_name?.startsWith(student.branch_name) ? student.branch_name : null,
                        student.group_name || "Grup yok"].filter(Boolean).join(" · ")}
                    </span>
                  </div>

                  <div className="paymentStatusStack">
                    {String(student.status || "").toLocaleLowerCase("tr-TR") === "passive" ? (
                      <span className="studentPassiveBadge">Pasif Öğrenci</span>
                    ) : null}

                    <div
                      className={
                        student.remaining_payment >
                        0
                          ? "paymentState debt"
                          : "paymentState paid"
                      }
                    >
                      {paymentStatus}
                    </div>
                  </div>
                </div>

                {student.enrollment_id && <div className="sprintPeriod"><span>Kayıt başlangıcı <strong>{formatDate(student.start_date)}</strong></span>{student.renewal_planned && student.renewal_start && <span>Yeni dönem <strong>{formatDate(student.renewal_start)}</strong></span>}</div>}
                <div className="paymentMoneyStrip">
                  <div>
                    <span><SprintIcons.package width={19} height={19} aria-hidden="true" /> Paket Ücreti
                    </span>
                    <strong>
                      {money(
                        student.package_price
                      )}
                    </strong>
                  </div>

                  <div className="received">
                    <span><SprintIcons.wallet width={19} height={19} aria-hidden="true" /> Alınan</span>
                    <strong>
                      {money(
                        student.total_paid
                      )}
                    </strong>
                  </div>

                  <div
                    className={
                      student.remaining_payment >
                      0
                        ? "remaining debt"
                        : "remaining"
                    }
                  >
                    <span><SprintIcons.clock width={19} height={19} aria-hidden="true" /> Kalan</span>
                    <strong>
                      {money(
                        student.remaining_payment
                      )}
                    </strong>
                  </div>
                </div>

                <section className="cardReceiptHistory" aria-label="Son iki ödeme">
                  <strong>Ödeme geçmişi</strong>
                    {quickFilter==="cash_pending" && <small>Tüm dönemlerde teslim bekleyen nakit · {money(cash.byStudent.get(student.id)||0)}</small>}
                    {invoiceLabels && student.payments.length>0 && <Link href="/fatura-merkezi" style={{fontSize:12,color:"#075985"}}>Son tahsilat · Fatura · {invoiceLabels[student.payments[0].id]||"Durum kaydı yok"}</Link>}
                  {student.payments.slice(0, 2).map(payment => (
                    <button type="button" key={payment.id} onClick={() => setHistoryStudent(student)}>
                      <span>{formatDate(payment.received_at)}</span><b>{money(payment.amount)} ›</b>
                    </button>
                  ))}
                  {!student.payments.length && <small>Bu dönem için tahsilat bulunmuyor.</small>}
                </section>

                <div className="paymentActions">
                  <button
                    type="button"
                    className="primaryPaymentButton"
                    disabled={String(student.status || "").toLocaleLowerCase("tr-TR") === "passive"}
                    title={String(student.status || "").toLocaleLowerCase("tr-TR") === "passive" ? "Pasif öğrenciye yeni tahsilat girilemez." : undefined}
                    onClick={() =>
                      openPaymentModal(
                        student
                      )
                    }
                  >
                    <PaymentIcon name="wallet" />
                    <span>Ödeme Al</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setHistoryStudent(
                        student
                      )
                    }
                  >
                    <PaymentIcon name="history" />
                    <span>Ödeme Geçmişi</span>
                  </button>

                  <button
                    type="button"
                    disabled={String(student.status || "").toLocaleLowerCase("tr-TR") === "passive"}
                    title={String(student.status || "").toLocaleLowerCase("tr-TR") === "passive" ? "Pasif öğrenci için aktif vade değişikliği yapılamaz." : undefined}
                    onClick={() =>
                      openDueDateModal(
                        student
                      )
                    }
                  >
                    <PaymentIcon name="calendar" />
                    <span>Vade Belirle</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      openMessage(
                        student,
                        "smart"
                      )
                    }
                  >
                    <PaymentIcon name="message" />
                    <span>WhatsApp Mesaj</span>
                  </button>

                  <Link
                    href={`/ogrenciler/${student.id}`}
                  >
                    <PaymentIcon name="file" />
                    <span>Öğrenci Dosyası</span>
                  </Link>
                </div>

                <div className="paymentPackageBox">
                  <div>
                    <span>
                      Aktif Paket
                    </span>
                    <strong>
                      {student.package_name ||
                        "—"}
                    </strong>
                  </div>

                  <div>
                    <span>Bu dönemde kalan ders</span>
                    <strong>
                      {
                        student.remaining_lessons
                      }
                    </strong>
                  </div>

                  <div>
                    <span>
                      {student.normal_end_date !== student.end_date ? "Telafi dahil bitiş" : "Kayıt Bitişi"}
                    </span>
                    <strong>
                      {formatDate(
                        student.end_date
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>
                      Ödeme Vadesi
                    </span>
                    <strong>
                      {formatDate(
                        student.due_date
                      )}
                    </strong>
                  </div>
                </div>

                <section aria-label="Dönem dersleri" style={{display:"grid", gap:6, padding:14, background:"#eef6ff", borderRadius:14, color:"#173861", fontSize:15}}>
                  <strong>Normal kalan {student.normal_remaining} · Telafi hakkı {student.compensation_remaining}</strong>
                  {student.makeup_dates.length > 0 && <span>Planlanan telafi · {student.makeup_dates.map(date => formatDate(date)).join(", ")}</span>}
                  {student.compensation_remaining > student.makeup_dates.length && <span>Tarih bekleyen telafi · {student.compensation_remaining - student.makeup_dates.length}</span>}
                  {!!student.other_period_dates?.length && <span>Diğer dönem telafileri · {student.other_period_dates.map(date => formatDate(date)).join(", ")} · Mevcut dönem toplamına dahil değil</span>}
                  {student.completed_makeups > 0 && <span>Tamamlanan telafi · {student.completed_makeups}</span>}
                  {student.normal_end_date && student.normal_end_date !== student.end_date && <span>Normal bitiş · {formatDate(student.normal_end_date)}</span>}
                  {student.renewal_balance && <>
                    <strong>Planlanan dönem · {formatDate(student.renewal_start)}</strong>
                    <span>{student.renewal_balance.price > 0 ? `Ücret ${money(student.renewal_balance.price)} · Alınan ${money(student.renewal_balance.paid)} · Kalan ${money(student.renewal_balance.remaining)}` : "Ücret belirlenmedi"}</span>
                  </>}
                  {student.package_price > 0 && Math.round(student.total_paid*100) > Math.round(student.package_price*100) && (
                    <strong style={{color:"#854609",background:"#fff6de",padding:"8px 10px",borderRadius:8}}>
                      Tahsilat paket tutarını {money(student.total_paid-student.package_price)} aşıyor. Yeni işlemden önce dönemleri ve ödeme açıklamalarını kontrol edin.
                    </strong>
                  )}
                  {student.extra_debt > 0 && <strong>Paket dışı ek borç · {money(student.extra_debt)}</strong>}
                </section>

                <div className="paymentSuggestion">
                  <div style={{display:"grid",gap:6}}>
                    <span className="paymentSuggestionLabel">
                      <PaymentIcon name="spark" />
                      Önerilen Mesaj
                    </span>

                    <strong>
                      {messageLabel(
                        suggested
                      )}
                    </strong>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openMessage(
                        student,
                        "smart"
                      )
                    }
                  >
                    Mesajı Aç
                  </button>
                </div>

                <div className="paymentContact">
                  <span>İletişim</span>

                  <strong>
                    {student.contact_phone ||
                      "Telefon bilgisi yok"}
                  </strong>
                </div>

                {student.last_payment_at ? (
                  <div className="paymentLastInfo">
                    Son ödeme:{" "}
                    <strong>
                      {formatDateTime(
                        student.last_payment_at
                      )}
                    </strong>

                    {student.last_payment_method
                      ? ` · ${paymentMethodLabel(student.last_payment_method)}`
                      : ""}
                  </div>
                ) : null}
              </article>
            );
          }
        )}

        {!filteredStudents.length ? (
          <div className="paymentEmpty">
            Seçilen filtrelere uygun öğrenci bulunamadı.
          </div>
        ) : null}
      </section>
      {listWindow.more}

      {selectedStudent ? (
        <div className="paymentModalBackdrop">
          <div className="paymentModal">
            <div className="paymentModalHeader">
              <div>
                <p>YENİ TAHSİLAT</p>

                <h2>
                  {studentName(
                    selectedStudent
                  )} <em className="sprintAge">{selectedStudent.ageText}</em>
                </h2>
              </div>

              <button
                type="button"
                disabled={
                  isPaymentPending
                }
                onClick={() =>
                  setSelectedStudent(
                    null
                  )
                }
              >
                ×
              </button>
            </div>

            <div className="paymentModalNotice">
              <strong>
                Aktif Paket:{" "}
                {selectedStudent.package_name ||
                  "—"}
              </strong>

              <span>
                Paket Ücreti:{" "}
                {money(
                  selectedStudent.package_price
                )}
              </span>

              <span>
                Alınan:{" "}
                {money(
                  selectedStudent.total_paid
                )}
              </span>

              <span>
                Kalan:{" "}
                {money(
                  selectedStudent.remaining_payment
                )}
              </span>
            </div>

            {selectedStudent.total_paid > selectedStudent.package_price ? <p className="paymentWarningBox">Paket tutarını aşan tahsilat: <strong>{money(selectedStudent.total_paid - selectedStudent.package_price)}</strong>. Çok dönemli ödeme açıklamasını kontrol edin.</p> : null}
            {!selectedStudent.enrollment_id ? (
              <div className="paymentWarningBox">
                Bu öğrenci için aktif kayıt/paket bulunamadığı için ödeme alınamaz.
              </div>
            ) : null}

            {selectedStudent.package_price <=
            0 ? (
              <div className="paymentWarningBox">
                Bu paketin ücret bilgisi tanımlı görünmüyor. Ödeme almadan önce paket ücretini kontrol edin.
              </div>
            ) : null}

            <label className="paymentField">
              <span>
                Ödeme Tutarı
              </span>

              <input
                type="number"
                min="0"
                step="0.01"
                value={paymentAmount}
                disabled={
                  isPaymentPending
                }
                onChange={(event) =>
                  setPaymentAmount(
                    event.target.value
                  )
                }
                placeholder="Örn. 4000"
                className="paymentInput"
              />
            </label>

            <label className="paymentField">
              <span>
                Ödeme Yöntemi
              </span>

              <select
                value={paymentMethod}
                disabled={
                  isPaymentPending
                }
                onChange={(event) =>
                  setPaymentMethod(
                    event.target
                      .value as PaymentMethod
                  )
                }
              >
                <option value="cash">
                  Nakit
                </option>

                <option value="card">
                  Kart
                </option>

                <option value="bank_transfer">
                  Havale
                </option>

                <option value="eft">
                  EFT
                </option>

                <option value="other">
                  Diğer
                </option>
              </select>
            </label>

            <label className="paymentField">
              <span>Açıklama</span>

              <textarea
                rows={4}
                value={
                  paymentDescription
                }
                disabled={
                  isPaymentPending
                }
                onChange={(event) =>
                  setPaymentDescription(
                    event.target.value
                  )
                }
                placeholder="Örn. Ağustos dönemi paket ödemesi"
              />
            </label>

            {paymentMethod ===
            "cash" ? (
              <div className="cashInfoBox">
                Nakit ödeme,
                <strong>
                  {" "}
                  personelde / kasaya teslim bekliyor
                </strong>{" "}
                statüsünde kaydedilecektir. Daha sonra Günlük Kasa ekranından teslim süreci tamamlanabilir.
              </div>
            ) : (
              <div className="nonCashInfoBox">
                Bu ödeme fiziki nakit teslimi gerektirmeyen ödeme yöntemiyle kaydedilecektir.
              </div>
            )}

            {paymentMessage ? (
              <div
                className={
                  paymentMessage.includes(
                    "başarıyla"
                  )
                    ? "paymentResult success"
                    : "paymentResult error"
                }
              >
                {paymentMessage}
              </div>
            ) : null}

            <div className="paymentModalActions">
              <button
                type="button"
                disabled={
                  isPaymentPending
                }
                onClick={() =>
                  setSelectedStudent(
                    null
                  )
                }
              >
                Vazgeç
              </button>

              <button
                type="button"
                className="savePaymentButton"
                disabled={
                  isPaymentPending ||
                  !selectedStudent.enrollment_id
                }
                onClick={submitPayment}
              >
                {isPaymentPending
                  ? "Kaydediliyor..."
                  : "Ödemeyi Kaydet"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {dueDateStudent ? (
        <div className="paymentModalBackdrop">
          <div className="paymentModal">
            <div className="paymentModalHeader">
              <div>
                <p>ÖDEME VADESİ</p>
                <h2>{studentName(dueDateStudent)} <em className="sprintAge">{dueDateStudent.ageText}</em></h2>
              </div>

              <button
                type="button"
                disabled={isDueDatePending}
                onClick={() =>
                  setDueDateStudent(null)
                }
              >
                ×
              </button>
            </div>

            <div className="paymentModalNotice">
              <strong>
                Aktif Paket: {dueDateStudent.package_name || "—"}
              </strong>
              <span>
                Mevcut vade: {formatDate(dueDateStudent.due_date)}
              </span>
              <span>
                Kalan ödeme: {money(dueDateStudent.remaining_payment)}
              </span>
            </div>

            {!dueDateStudent.enrollment_id ? (
              <div className="paymentWarningBox">
                Bu öğrenci için aktif kayıt/paket bulunamadığı için vade tarihi belirlenemez.
              </div>
            ) : null}

            <label className="paymentField">
              <span>Ödeme Vade Tarihi</span>
              <input
                type="date"
                value={dueDateValue}
                disabled={isDueDatePending}
                onChange={(event) =>
                  setDueDateValue(event.target.value)
                }
                className="paymentInput"
              />
            </label>

            <div className="dueDateHelpBox">
              Bu tarih kaydedildiğinde öğrenci; vade yaklaşınca <strong>Bu Hafta Ödeme Yapacak</strong>, tarih geçerse <strong>Gecikmiş Ödeme</strong> listelerine otomatik girer. Kayıt yenilemesi de yaklaşıyorsa sistem <strong>Ödeme + Yenileme</strong> mesajını önerir.
            </div>

            {dueDateMessage ? (
              <div
                className={
                  dueDateMessage.includes("başarıyla") ||
                  dueDateMessage.includes("kaldırıldı")
                    ? "paymentResult success"
                    : "paymentResult error"
                }
              >
                {dueDateMessage}
              </div>
            ) : null}

            <div className="paymentModalActions">
              <button
                type="button"
                disabled={isDueDatePending}
                onClick={() => {
                  setDueDateValue("");
                }}
              >
                Vade Tarihini Kaldır
              </button>

              <button
                type="button"
                disabled={isDueDatePending}
                onClick={() =>
                  setDueDateStudent(null)
                }
              >
                Vazgeç
              </button>

              <button
                type="button"
                className="savePaymentButton"
                disabled={
                  isDueDatePending ||
                  !dueDateStudent.enrollment_id
                }
                onClick={savePaymentDueDate}
              >
                {isDueDatePending
                  ? "Kaydediliyor..."
                  : "✓ Vade Tarihini Kaydet"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {historyStudent ? (
        <div className="paymentModalBackdrop">
          <div className="paymentModal historyModal" role="dialog" aria-modal="true" aria-label="Ödeme geçmişi">
            <div className="paymentModalHeader">
              <div>
                <p>
                  ÖDEME GEÇMİŞİ
                </p>

                <h2>
                  {studentName(
                    historyStudent
                  )} <em className="sprintAge">{historyStudent.ageText}</em>
                </h2>
              </div>

              <button
                type="button"
                aria-label="Ödeme geçmişini kapat"
                onClick={() =>
                  setHistoryStudent(
                    null
                  )
                }
              >
                ×
              </button>
            </div>

            <div className="paymentHistoryList">
              {historyStudent.payments.map(
                (payment) => (
                  <div
                    key={payment.id}
                    className="paymentHistoryItem"
                  >
                    <div>
                      <strong>
                        {money(
                          payment.amount
                        )}
                      </strong>

                      <span>
                        {paymentMethodLabel(payment.payment_method)}
                      </span>
                    </div>

                    <div>
                      <strong>
                        {formatDateTime(
                          payment.received_at
                        )}
                      </strong>

                      <span>
                        {payment.description ||
                          "Açıklama yok"}
                      </span>
                    </div>

                    <div>
                      <span>
                        Kasa Durumu
                      </span>

                      <strong>
                        {cashStatusLabel(payment.cash_handover_status)}
                        {invoiceLabels && <small> · Fatura · {invoiceLabels[payment.id]||"Durum kaydı yok"}</small>}
                      </strong>
                    </div>
                  </div>
                )
              )}

              {!historyStudent.payments.length ? (
                <div className="paymentEmpty">
                  Bu aktif paket için henüz ödeme hareketi bulunmuyor.
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {messageStudent ? (
        <div className="paymentModalBackdrop">
          <div className="paymentModal messageModal">
            <div className="paymentModalHeader">
              <div>
                <p>
                  WHATSAPP MESAJ MERKEZİ
                </p>

                <h2>
                  {studentName(
                    messageStudent
                  )} <em className="sprintAge">{messageStudent.ageText}</em>
                </h2>
              </div>

              <button
                type="button"
                onClick={() =>
                  setMessageStudent(
                    null
                  )
                }
              >
                ×
              </button>
            </div>

            <label className="paymentField">
              <span>Mesaj Türü</span>

              <select
                value={messageType}
                onChange={(event) =>
                  changeMessageType(
                    event.target
                      .value as MessageType
                  )
                }
              >
                <option value="smart">
                  Akıllı Öneri
                </option>

                <option value="payment_reminder">
                  Ödeme Hatırlatma
                </option>

                <option value="payment_due">
                  Ödeme Tarihi Geldi
                </option>

                <option value="payment_overdue">
                  Gecikmiş Ödeme
                </option>

                <option value="renewal">
                  Kayıt Yenileme
                </option>

                <option value="renewal_payment">
                  Kayıt Yenileme + Ödeme
                </option>

                <option value="period_summary">Dönem ve ödeme özeti</option>
                <option value="payment_received">
                  Ödeme Alındı
                </option>
              </select>
            </label>

            <div className="paymentMessageInfo">
              <div>
                <span>
                  Aktif Paket
                </span>

                <strong>
                  {messageStudent.package_name ||
                    "—"}
                </strong>
              </div>

              <div>
                <span>Kalan Ders</span>

                <strong>
                  {
                    messageStudent.remaining_lessons
                  }
                </strong>
              </div>

              <div>
                <span>
                  Mevcut Dönem Borcu
                </span>

                <strong>
                  {money(
                    messageStudent.remaining_payment
                  )}
                </strong>
              </div>

              <div>
                <span>
                  Mevcut Dönem Ücreti
                </span>

                <strong>
                  {money(
                    messageStudent.package_price
                  )}
                </strong>
              </div>
            </div>

            <label className="paymentField">
              <span>
                Mesaj Önizleme
              </span>

              <textarea
                value={messageText}
                onChange={(event) =>
                  setMessageText(
                    event.target.value
                  )
                }
                rows={18}
              />
            </label>

            <div className="paymentModalActions">
              <button
                type="button"
                onClick={() =>
                  setMessageText(
                    buildMessage(
                      messageStudent,
                      messageType,
                      messageBodies,
                    )
                  )
                }
              >
                Mesajı Yenile
              </button>

              <button
                type="button"
                className="whatsappButton"
                onClick={openWhatsApp}
              >
                WhatsApp&apos;ta Aç
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <style jsx>{`
        .paymentSummaryGrid {
          display: grid;
          grid-template-columns: repeat(
            4,
            minmax(0, 1fr)
          );
          gap: 12px;
          margin-bottom: 16px;
        }

        .paymentSummaryCard {
          appearance: none;
          border: 1px solid #dbe5f1;
          background: #fff;
          border-radius: 18px;
          padding: 18px;
          text-align: left;
          cursor: pointer;
          min-height: 100px;
        }

        .paymentSummaryCard span {
          display: block;
          color: #64748b;
          font-size: 12px;
          font-weight: 700;
          margin-bottom: 8px;
        }

        .paymentSummaryCard strong {
          color: #10213a;
          font-size: 23px;
        }

        .paymentSummaryCard.danger {
          border-color: #fecaca;
        }

        .paymentSummaryCard.warning {
          border-color: #fed7aa;
        }

        .paymentSummaryCard.success {
          border-color: #bbf7d0;
        }

        .paymentQuickSection,
        .paymentToolbar {
          background: #fff;
          border: 1px solid #dbe5f1;
          border-radius: 18px;
          padding: 16px;
          margin-bottom: 16px;
        }

        .paymentQuickTitle {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 16px;
          margin-bottom: 12px;
        }

        .paymentQuickTitle p,
        .paymentModalHeader p {
          margin: 0 0 4px;
          color: #2563eb;
          font-size: 11px;
          font-weight: 900;
          letter-spacing: 0.08em;
        }

        .paymentQuickTitle h2,
        .paymentModalHeader h2 {
          margin: 0;
          color: #10213a;
        }

        .paymentQuickButtons {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .paymentQuickButtons button {
          border: 1px solid #dbe5f1;
          background: #f8fafc;
          border-radius: 14px;
          padding: 10px 12px;
          font-weight: 800;
          color: #334155;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 44px;
          transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease, background .16s ease;
        }

        .paymentQuickButtons button:active {
          transform: scale(.985);
        }

        .paymentQuickIcon {
          width: 30px;
          height: 30px;
          border-radius: 10px;
          display: inline-grid;
          place-items: center;
          background: #eaf2ff;
          color: #156ff5;
          flex: 0 0 30px;
        }

        .paymentQuickLabel {
          line-height: 1.15;
        }

        .paymentQuickButtons button.active {
          background: #156ff5;
          border-color: #156ff5;
          color: #fff;
          box-shadow: 0 8px 20px rgba(21, 111, 245, .2);
        }

        .paymentQuickButtons button.active .paymentQuickIcon {
          background: rgba(255,255,255,.16);
          color: #fff;
        }

        .paymentToolbar {
          display: grid;
          grid-template-columns:
            minmax(0, 1fr)
            240px
            auto
            auto;
          gap: 10px;
          align-items: center;
        }

        .paymentToolbar input,
        .paymentToolbar select,
        .paymentToolbar button,
        .paymentField select,
        .paymentField textarea,
        .paymentInput {
          width: 100%;
          box-sizing: border-box;
          border: 1px solid #dbe5f1;
          border-radius: 12px;
          background: #fff;
          padding: 11px 13px;
          font: inherit;
          color: #10213a;
        }

        .paymentToolbar button {
          width: auto;
          cursor: pointer;
          font-weight: 800;
          min-height: 44px;
        }

        .paymentToolbar .passiveToggle {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          white-space: nowrap;
          background: #f8fafc;
          color: #475569;
        }

        .paymentToolbar .passiveToggle.active {
          background: #fff7ed;
          border-color: #fdba74;
          color: #9a3412;
        }

        .passiveToggleDot {
          width: 10px;
          height: 10px;
          border-radius: 999px;
          background: #94a3b8;
          box-shadow: 0 0 0 4px rgba(148, 163, 184, .12);
          flex: 0 0 10px;
        }

        .passiveToggle.active .passiveToggleDot {
          background: #f97316;
          box-shadow: 0 0 0 4px rgba(249, 115, 22, .14);
        }

        .paymentStudentGrid {
          display: grid;
          grid-template-columns: repeat(
            2,
            minmax(0, 1fr)
          );
          gap: 14px;
        }

        .paymentStudentCard {
          background: #fff;
          border: 1px solid #dbe5f1;
          border-radius: 20px;
          padding: 18px;
        }

        .paymentStudentCard.passiveStudentCard {
          border-color: #f1c7a6;
          background: linear-gradient(180deg, #fffdfb 0%, #fffaf5 100%);
        }

        .paymentStatusStack {
          display: grid;
          justify-items: end;
          gap: 7px;
        }

        .studentPassiveBadge {
          display: inline-flex;
          align-items: center;
          border-radius: 999px;
          padding: 6px 9px;
          background: #fff1e8;
          color: #b54708;
          font-size: 10px;
          font-weight: 900;
          white-space: nowrap;
        }

        .paymentCardTop {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 14px;
          margin-bottom: 14px;
        }

        .paymentCardTop p {
          margin: 0 0 4px;
          color: #1570ef;
          font-size: 11px;
          font-weight: 900;
        }

        .paymentCardTop h3 {
          margin: 0 0 4px;
          color: #10213a;
          font-size: 19px;
        }

        .paymentCardTop span {
          color: #64748b;
          font-size: 12px;
        }

        .paymentState {
          border-radius: 999px;
          padding: 7px 10px;
          font-size: 11px;
          font-weight: 900;
          white-space: nowrap;
        }

        .paymentState.debt {
          color: #b42318;
          background: #fee4e2;
        }

        .paymentState.paid {
          color: #067647;
          background: #dcfae6;
        }

        .paymentPackageBox {
          display: grid;
          grid-template-columns: repeat(
            4,
            minmax(0, 1fr)
          );
          border: 1px solid #e2e8f0;
          border-radius: 14px;
          overflow: hidden;
          margin-bottom: 12px;
        }

        .paymentPackageBox > div {
          padding: 11px;
          border-right: 1px solid #e2e8f0;
        }

        .paymentPackageBox > div:last-child {
          border-right: 0;
        }

        .paymentPackageBox span,
        .paymentMoneyStrip span,
        .paymentMessageInfo span,
        .paymentContact span,
        .paymentHistoryItem span {
          display: block;
          color: #64748b;
          font-size: 10px;
          margin-bottom: 4px;
        }

        .paymentPackageBox strong,
        .paymentMoneyStrip strong {
          font-size: 13px;
          color: #10213a;
        }

        .paymentMoneyStrip {
          display: grid;
          grid-template-columns: repeat(
            3,
            minmax(0, 1fr)
          );
          border-radius: 14px;
          background: #f8fafc;
          margin-bottom: 12px;
        }

        .paymentMoneyStrip > div {
          padding: 13px;
          text-align: center;
        }

        .paymentMoneyStrip .received strong {
          color: #067647;
        }

        .paymentMoneyStrip .debt strong {
          color: #b42318;
        }

        .paymentSuggestion {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          border: 1px solid #bfdbfe;
          background: #eff6ff;
          border-radius: 14px;
          padding: 11px 12px;
          margin-bottom: 12px;
        }

        .paymentSuggestion span {
          display: block;
          font-size: 10px;
          color: #2563eb;
        }

        .paymentSuggestion .paymentSuggestionLabel {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-weight: 900;
        }

        .paymentSuggestion strong {
          color: #10213a;
          font-size: 13px;
        }

        .paymentSuggestion button {
          border: 0;
          border-radius: 10px;
          background: #156ff5;
          color: #fff;
          font-weight: 800;
          padding: 9px 11px;
          cursor: pointer;
        }

        .paymentContact {
          margin-bottom: 12px;
        }

        .paymentActions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .paymentActions button,
        .paymentActions a {
          border: 1px solid #dbe5f1;
          border-radius: 12px;
          background: #fff;
          color: #10213a;
          padding: 10px 12px;
          font-size: 12px;
          font-weight: 800;
          text-decoration: none;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          min-height: 42px;
          transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease;
        }

        .paymentActions button:active,
        .paymentActions a:active {
          transform: scale(.985);
        }

        .paymentActions button:hover,
        .paymentActions a:hover {
          border-color: #b9cbe0;
          box-shadow: 0 6px 16px rgba(15, 45, 80, .08);
        }

        .paymentActions button:disabled {
          cursor: not-allowed;
          opacity: .48;
          box-shadow: none;
          transform: none;
        }

        .paymentActions
          .primaryPaymentButton {
          background: #156ff5;
          border-color: #156ff5;
          color: #fff;
        }

        .paymentLastInfo {
          color: #64748b;
          font-size: 11px;
          margin-top: 11px;
        }

        .paymentEmpty {
          grid-column: 1 / -1;
          background: #fff;
          border: 1px solid #dbe5f1;
          border-radius: 16px;
          padding: 30px;
          color: #64748b;
          text-align: center;
        }

        .paymentModalBackdrop {
          position: fixed;
          inset: 0;
          z-index: 1000;
          background: rgba(
            15,
            23,
            42,
            0.58
          );
          display: flex;
          justify-content: center;
          align-items: center;
          padding: 18px;
        }

        .paymentModal {
          width: min(680px, 100%);
          max-height: 92vh;
          overflow: auto;
          background: #fff;
          border-radius: 22px;
          padding: 20px;
          box-shadow: 0 30px 80px
            rgba(15, 23, 42, 0.25);
        }

        .historyModal,
        .messageModal {
          width: min(780px, 100%);
        }

        .paymentModalHeader {
          display: flex;
          justify-content: space-between;
          gap: 15px;
          align-items: flex-start;
          margin-bottom: 16px;
        }

        .paymentModalHeader > button {
          border: 0;
          width: 36px;
          height: 36px;
          border-radius: 10px;
          background: #f1f5f9;
          font-size: 22px;
          cursor: pointer;
        }

        .paymentModalNotice {
          border-radius: 14px;
          padding: 14px;
          margin-bottom: 14px;
          background: #eff6ff;
        }

        .paymentModalNotice span {
          display: block;
          margin-top: 5px;
          color: #475569;
        }

        .paymentWarningBox,
        .cashInfoBox,
        .nonCashInfoBox,
        .paymentResult {
          border-radius: 12px;
          padding: 12px;
          margin-bottom: 14px;
          font-size: 12px;
          line-height: 1.5;
        }

        .paymentWarningBox,
        .cashInfoBox {
          background: #fff7ed;
          color: #9a3412;
        }

        .nonCashInfoBox,
        .paymentResult.success {
          background: #ecfdf3;
          color: #067647;
        }

        .dueDateHelpBox {
          border-radius: 12px;
          padding: 12px;
          margin-bottom: 14px;
          background: #eff6ff;
          color: #1e40af;
          font-size: 12px;
          line-height: 1.55;
        }

        .paymentResult.error {
          background: #fef2f2;
          color: #b42318;
        }

        .paymentField {
          display: block;
          margin-bottom: 14px;
        }

        .paymentField > span {
          display: block;
          margin-bottom: 6px;
          color: #475569;
          font-size: 12px;
          font-weight: 800;
        }

        .paymentField textarea {
          resize: vertical;
          line-height: 1.55;
        }

        .paymentHistoryList {
          display: grid;
          gap: 9px;
        }

        .paymentHistoryItem {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 10px;
          align-items: center;
          border: 1px solid #e2e8f0;
          border-radius: 13px;
          padding: 12px;
        }

        .paymentMessageInfo {
          display: grid;
          grid-template-columns: repeat(
            4,
            minmax(0, 1fr)
          );
          gap: 8px;
          margin-bottom: 14px;
        }

        .paymentMessageInfo > div {
          background: #f8fafc;
          border-radius: 12px;
          padding: 11px;
        }

        .paymentModalActions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
        }

        .paymentModalActions button {
          border: 1px solid #dbe5f1;
          background: #fff;
          border-radius: 11px;
          padding: 11px 14px;
          font-weight: 800;
          cursor: pointer;
        }

        .paymentModalActions
          .whatsappButton {
          border-color: #16a34a;
          background: #16a34a;
          color: #fff;
        }

        .paymentModalActions
          .savePaymentButton {
          border-color: #156ff5;
          background: #156ff5;
          color: #fff;
        }

        @media (
          max-width: 1100px
        ) {
          .paymentSummaryGrid {
            grid-template-columns: repeat(
              2,
              minmax(0, 1fr)
            );
          }

          .paymentStudentGrid {
            grid-template-columns: 1fr;
          }
        }

        @media (
          max-width: 720px
        ) {
          .paymentSummaryGrid {
            grid-template-columns: repeat(
              2,
              minmax(0, 1fr)
            );
          }

          .paymentToolbar {
            grid-template-columns: 1fr;
          }

          .paymentPackageBox {
            grid-template-columns: repeat(
              2,
              minmax(0, 1fr)
            );
          }

          .paymentMoneyStrip {
            grid-template-columns: repeat(
              3,
              minmax(0, 1fr)
            );
          }

          .paymentMessageInfo {
            grid-template-columns: repeat(
              2,
              minmax(0, 1fr)
            );
          }

          .paymentHistoryItem {
            grid-template-columns: 1fr;
          }

          .paymentSuggestion {
            align-items: stretch;
            flex-direction: column;
          }
        }

        @media (
          max-width: 460px
        ) {
          .paymentSummaryGrid {
            grid-template-columns: 1fr;
          }

          .paymentMoneyStrip {
            grid-template-columns: 1fr;
          }

          .paymentMessageInfo {
            grid-template-columns: 1fr;
          }

          .paymentPackageBox {
            grid-template-columns: 1fr;
          }

          .paymentActions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .paymentActions button,
          .paymentActions a {
            width: 100%;
            text-align: center;
            box-sizing: border-box;
          }

          .paymentQuickButtons {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .paymentQuickButtons button {
            min-width: 0;
            padding: 9px 8px;
            gap: 6px;
          }

          .paymentQuickIcon {
            width: 28px;
            height: 28px;
            flex-basis: 28px;
          }
        }
      
@media screen and (max-width: 740px) {
  .paymentStudentCard { min-width:0; border-radius:15px; }
  .paymentCardTop { background:#eaf6f8; color:#102b47; padding:10px; border-radius:10px; gap:8px; flex-wrap:wrap; overflow-wrap:anywhere; }
  .paymentHistoryItem { min-width:0; overflow-wrap:anywhere; line-height:1.4; }
  .paymentActions button { min-height:44px; box-sizing:border-box; }
  .paymentMoneyStrip { grid-template-columns:minmax(0,1fr); }
  .paymentMoneyStrip > div { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px; border:0; }
  .paymentMoneyStrip > div + div { border-top:1px solid #d7e4ec; }
  .paymentMoneyStrip strong { font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
}

@media screen and (max-width: 740px) {
.paymentCardTop { display:grid; grid-template-columns:minmax(0,1fr); align-items:center; }
  .paymentCardTop .paymentStatusStack { grid-column:1; display:flex; flex-direction:row; flex-wrap:wrap; justify-content:flex-start; }
  .paymentCardTop p {display:flex; align-items:center; gap:7px; color:#086668; font-size:13px;}
  .paymentCardTop h3 { font-size:18px; line-height:1.25; overflow-wrap:anywhere; }
  .paymentStudentCard .paymentMoneyStrip { border:1px solid #cfdeeb; border-radius:12px; background:#f6fafd; }
  .paymentStudentCard .paymentMoneyStrip span { display:flex; gap:8px; align-items:center; font-size:14px; text-transform:none; color:#163657; }
  .paymentStudentCard .paymentMoneyStrip strong { font-size:17px; text-align:right; }
  .paymentActions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; }
  .paymentActions button { min-width:0; white-space:normal; overflow-wrap:anywhere; }
  .paymentActions .primaryPaymentButton { grid-column:1/-1; background:#076e70; color:white; }
}

.cardReceiptHistory { display:grid; gap:4px; padding:10px 14px; }
.cardReceiptHistory button { display:flex; align-items:center; justify-content:space-between; padding:8px 0; border:0; border-bottom:1px solid #dde6ed; background:white; color:#183956; cursor:pointer; }
@media (max-width:740px) {
  .paymentStudentCard .paymentPackageBox { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); }
  .paymentStudentCard .paymentPackageBox > div { padding:8px; min-width:0; }
  .historyModal .paymentHistoryItem { gap:6px; padding:10px 12px; }
  .historyModal .paymentHistoryItem > div { display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 10px; }
  .historyModal .paymentHistoryItem strong { font-variant-numeric:tabular-nums; }
  .historyModal .paymentModalHeader button { min-width:44px; min-height:44px; }
}
`}</style>
    </>
  );
}
