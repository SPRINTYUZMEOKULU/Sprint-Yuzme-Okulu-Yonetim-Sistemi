"use client";

import { canNotifyApproval } from "@/lib/messaging/approval-whatsapp";
import { formatDisplayDateTime } from "@/lib/dates/display";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

type StudentInfo = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  emergency_contact_phone: string | null;
  branch_id: string | null;
};

type Category = "finance" | "student" | "enrollment" | "lesson" | "attendance" | "staff" | "system";
type StatusFilter = "pending" | "approved" | "rejected" | "cancelled" | "all";
type CategoryFilter = "all" | Category;

type ApprovalRequest = {
  id: string;
  source: "approval_request" | "student_status" | "lesson_adjustment";
  category: Category;
  module?: string | null;
  priority?: string | null;
  request_type: string;
  request_label?: string | null;
  student_id: string | null;
  branch_id: string | null;
  group_id: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  lesson_count: number | null;
  reason: string | null;
  description: string | null;
  old_status: string | null;
  new_status: string | null;
  requested_status: string | null;
  old_values?: Record<string, unknown>;
  new_values?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  status: string;
  approval_block_reason?: string | null;
  requested_by: string | null;
  requested_by_name?: string | null;
  requested_at: string | null;
  created_at: string | null;
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  review_note?: string | null;
  staff_note?: string | null;
  applied_at?: string | null;
  student: StudentInfo | null;
  recipient_phone?: string | null;
  recipient_type?: "student" | "guardian" | "emergency" | null;
  suggested_message?: string | null;
  whatsapp_status?: "opened" | "sent" | "unknown";
};

type ApiResponse = {
  student_id?: string | null;
  suggested_message?: string;
  ok: boolean;
  error?: string;
  details?: string;
  paymentRequired?: boolean;
  requests?: ApprovalRequest[];
  message?: string;
};

const CATEGORY_OPTIONS: Array<{ key: CategoryFilter; label: string; icon: string }> = [
  { key: "all", label: "Tümü", icon: "▦" },
  { key: "finance", label: "Finans & Kasa", icon: "₺" },
  { key: "student", label: "Öğrenci", icon: "●" },
  { key: "enrollment", label: "Kayıt / Paket", icon: "▤" },
  { key: "lesson", label: "Ders / Telafi", icon: "≈" },
  { key: "attendance", label: "Yoklama", icon: "✓" },
  { key: "staff", label: "Personel", icon: "◆" },
  { key: "system", label: "Sistem", icon: "⚙" },
];

const STATUS_OPTIONS: Array<{ key: StatusFilter; label: string }> = [
  { key: "pending", label: "Bekleyen" },
  { key: "approved", label: "Onaylanan" },
  { key: "rejected", label: "Reddedilen" },
  { key: "cancelled", label: "İptal Edilen" },
  { key: "all", label: "Tüm Talepler" },
];

function formatDate(value?: string | null) {
  if (!value) return "—";
  try {
    return formatDisplayDateTime(new Date(value));
  } catch {
    return value;
  }
}

const FIELD_LABELS: Record<string,string> = { planned_end_date:"Planlanan kayıt bitiş tarihi", callback_pending:"Geri arama bekleniyor", freeze_start_date:"Dondurma başlangıç tarihi", freeze_resume_date:"Derse dönüş tarihi", status:"Durum", lesson_count:"Ders sayısı", group_id:"Grup", branch_id:"Şube", student_id:"Öğrenci", start_date:"Başlangıç tarihi", end_date:"Bitiş tarihi", reason:"Gerekçe", remaining_lessons:"Kalan ders", payment_due_date:"Ödeme vadesi" };
function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Evet" : "Hayır";
  if (typeof value === "number") return new Intl.NumberFormat("tr-TR").format(value);
  if (Array.isArray(value)) return value.map(formatValue).join(", ");
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "—";
    }
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join(".");
  if (value === "passive") return "Pasif";
  if (value === "active") return "Aktif";
  if (value === "frozen") return "Donduruldu";
  if (value === "registration_declined") return "Kayıt Gerçekleşmedi";
  if (value === "pre_registration") return "Ön Kayıt";
  return String(value);
}

function getStudentName(request: ApprovalRequest) {
  const full = `${request.student?.first_name ?? ""} ${request.student?.last_name ?? ""}`.trim();
  return full || "İlgili Kayıt";
}

function getRequestLabel(request: ApprovalRequest) {
  if (request.request_label) return request.request_label;
  const labels: Record<string, string> = {
    payment_due_date_change: "Ödeme Vadesi Değiştirme",
    payment_edit: "Ödeme Düzeltme",
    payment_cancel: "Ödeme İptal / Silme",
    cash_handover_approve: "Kasa Teslim Onayı",
    made_passive: "Pasife Alma",
    deactivate: "Pasife Alma",
    made_active: "Aktife Alma",
    activate: "Aktife Alma",
    individual_compensation: "Bireysel Telafi",
    bulk_compensation: "Toplu Telafi",
    lesson_count_change: "Ders Sayısı Değişikliği",
    compensation_add: "Telafi Ekleme",
    compensation_delete: "Telafi Silme",
    attendance_edit: "Yoklama Düzeltme",
    attendance_history_import: "Geçmiş Yoklama Aktarımı",
    lesson_right_change: "Ders Hakkı Düzeltme",
    group_change: "Grup Değişikliği",
    branch_change: "Şube Değişikliği",
    enrollment_freeze: "Kayıt Dondurma",
    enrollment_cancel: "Kayıt İptali",
    package_change: "Paket Değişikliği",
    staff_role_change: "Personel Yetki / Rol Değişikliği",
    staff_delete: "Personel Silme / Pasife Alma",
    registration_custom_lesson_count: "Kesin Kayıt · Standart Dışı Ders Sayısı",
  };
  return labels[request.request_type] || request.request_type || "İşlem Talebi";
}



function CategoryIcon({category}:{category:CategoryFilter}) {
  const paths:Record<CategoryFilter,string>={all:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",finance:"M3 5h18v14H3z M3 10h18 M7 15h3",student:"M16 7a4 4 0 1 1-8 0a4 4 0 0 1 8 0 M4 21v-2a8 8 0 0 1 16 0v2",enrollment:"M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h5",lesson:"M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h3 M8 17h7",attendance:"M4 5h16v16H4z M8 13l3 3 5-6",staff:"M9 8a3 3 0 1 1-6 0a3 3 0 0 1 6 0 M13 21v-3a6 6 0 0 0-12 0 M19 5a3 3 0 0 1 0 6 M17 15a5 5 0 0 1 6 5",system:"M4 7h16 M4 17h16 M8 4v6 M16 14v6"};
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[category]}/></svg>;
}

function statusLabel(status: string) {
  if (status === "pending") return "Yönetici Onayı Bekliyor";
  if (status === "approved") return "Onaylandı";
  if (status === "rejected") return "Reddedildi";
  if (status === "cancelled") return "İptal Edildi";
  return status || "Bilinmiyor";
}

function statusClass(status: string) {
  return `statusBadge ${status === "approved" ? "approved" : status === "rejected" ? "rejected" : status === "cancelled" ? "cancelled" : "pending"}`;
}

function cleanPhone(phone: string) {
  return phone.replace(/\D/g, "");
}

function createWhatsAppUrl(phone: string, message: string) {
  let cleaned = cleanPhone(phone);
  if (cleaned.startsWith("0")) cleaned = `90${cleaned.slice(1)}`;
  else if (cleaned.length === 10) cleaned = `90${cleaned}`;
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(message)}`;
}

async function readJsonSafely(response: Response) {
  const text = await response.text();
  if (!text) return { ok: false, error: `Sunucudan boş yanıt alındı. HTTP ${response.status}` };
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: "Sunucudan geçersiz yanıt alındı.", details: text.slice(0, 500) };
  }
}

export default function ApprovalCenterClientV2({initialStatus,initialRequestId,initialStudentId,canManageStudentRequests=false}:{initialStatus?:string;initialRequestId?:string;initialStudentId?:string;canManageStudentRequests?:boolean}) {
  const processingRef=useRef(false);
  const [focused,setFocused]=useState(Boolean(initialRequestId||initialStudentId));
  const [allRequests, setAllRequests] = useState<ApprovalRequest[]>([]);
  const defaultStatus = STATUS_OPTIONS.find((option) => option.key === initialStatus)?.key ?? "pending";
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(focused ? "all" : defaultStatus);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [whatsappDraft, setWhatsappDraft] = useState<ApprovalRequest | null>(null);
  const [whatsappOpened, setWhatsappOpened] = useState<Record<string, boolean>>({});
  const [confirmingWhatsApp, setConfirmingWhatsApp] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmedActivation, setConfirmedActivation] = useState<{ id: string; debt: number } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadSequence = useRef(0);

  async function loadRequests() {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/approval-center?status=all", { method: "GET", cache: "no-store" });
      const data = (await readJsonSafely(response)) as ApiResponse;
      if (!response.ok || !data.ok) throw new Error(data.details || data.error || "Onay talepleri alınamadı.");
      if (sequence === loadSequence.current) setAllRequests(data.requests ?? []);
    } catch (err) {
      if (sequence === loadSequence.current) setError(err instanceof Error ? err.message : "Onay talepleri yüklenirken hata oluştu.");
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    void loadRequests();
    function refreshOnFocus() {
      if (!processingRef.current) void loadRequests();
    }
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);

  const scopedRequests = useMemo(() => {
    if (!focused) return allRequests;
    return allRequests.filter(request =>
      (!initialRequestId || request.id === initialRequestId) &&
      (!initialStudentId || request.student_id === initialStudentId)
    );
  }, [allRequests,focused,initialRequestId,initialStudentId]);

  const globalCounts = useMemo(() => ({
    total: scopedRequests.length,
    pending: scopedRequests.filter((item) => item.status === "pending").length,
    approved: scopedRequests.filter((item) => item.status === "approved").length,
    rejected: scopedRequests.filter((item) => item.status === "rejected").length,
    cancelled: scopedRequests.filter((item) => item.status === "cancelled").length,
  }), [scopedRequests]);

  const statusRequests = useMemo(() => {
    if (statusFilter === "all") return scopedRequests;
    return scopedRequests.filter((item) => item.status === statusFilter);
  }, [scopedRequests, statusFilter]);

  const categoryCounts = useMemo(() => ({
    all: statusRequests.length,
    finance: statusRequests.filter((item) => item.category === "finance").length,
    student: statusRequests.filter((item) => item.category === "student").length,
    enrollment: statusRequests.filter((item) => item.category === "enrollment").length,
    lesson: statusRequests.filter((item) => item.category === "lesson").length,
    attendance: statusRequests.filter((item) => item.category === "attendance").length,
    staff: statusRequests.filter((item) => item.category === "staff").length,
    system: statusRequests.filter((item) => item.category === "system").length,
    critical: statusRequests.filter((item) => (item.priority ?? "").toLowerCase() === "critical").length,
  }), [statusRequests]);

  const visibleRequests = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("tr-TR");
    return statusRequests.filter((request) => {
      if (categoryFilter !== "all" && request.category !== categoryFilter) return false;
      if (criticalOnly && (request.priority || "").toLowerCase() !== "critical") return false;
      const date = request.requested_at || request.created_at;
      if (dateFrom && date && new Date(date).getTime() < new Date(`${dateFrom}T00:00:00+03:00`).getTime()) return false;
      if (dateTo && date && new Date(date).getTime() >= new Date(`${dateTo}T00:00:00+03:00`).getTime()+86400000) return false;
      if (!query) return true;
      return [
        getStudentName(request), request.student?.guardian_name, request.id, request.request_type, request.request_label,
        request.reason, request.description, request.requested_by_name, request.reviewed_by_name,
        request.entity_type, request.entity_id, request.module, request.category,
      ].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR").includes(query);
    });
  }, [statusRequests, categoryFilter, criticalOnly, dateFrom, dateTo, search,focused,initialRequestId,initialStudentId]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, categoryFilter, search, dateFrom, dateTo, criticalOnly, focused, pageSize]);

  const pageCount = Math.max(1, Math.ceil(visibleRequests.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRequests = visibleRequests.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedRequest = pageRequests.find(request => `${request.source}:${request.id}` === selectedId) ?? pageRequests[0];

  const isActivation = selectedRequest?.source === "student_status" && selectedRequest.request_type === "activate";
  const activationDebt = selectedRequest?.metadata?.activation_debt;
  const debt = typeof activationDebt === "number" ? activationDebt : null;
  const confirmingDebt = debt !== null && debt > 0 && confirmedActivation?.id === selectedRequest?.id &&
    confirmedActivation?.debt === debt;
  const debtLabel = debt?.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function processRequest(request: ApprovalRequest, action: "approve" | "reject" | "cancel" | "note", confirmedDebt?: number) {
    if (processingRef.current || (action === "approve" && request.approval_block_reason)) return;
    let reviewNote = "";
    if (action === "cancel" || action === "note") {
      const note = window.prompt(
        action === "cancel" ? "Talebi iptal etme gerekçesini yazınız:" : "Yönetici notunu yazınız:",
        action === "note" ? request.staff_note || "" : "",
      );
      if (note === null) return;
      reviewNote = note.trim();
      if (!reviewNote) {
        window.alert("Lütfen bir açıklama yazın.");
        return;
      }
    } else if (action === "reject") {
      const note = window.prompt(`${getRequestLabel(request)} talebini reddetme gerekçesini yazınız:`);
      if (note === null) return;
      reviewNote = note.trim();
      if (!reviewNote) {
        window.alert("Reddetme gerekçesi zorunludur.");
        return;
      }
    } else if (confirmedDebt === undefined) {
      const confirmed = window.confirm(`"${getRequestLabel(request)}" talebini onaylamak istediğinize emin misiniz?\n\nBu işlem ilgili modülde uygulanacaktır.`);
      if (!confirmed) return;
      reviewNote = window.prompt("İsterseniz yönetici notu ekleyebilirsiniz:", "")?.trim() || "";
    }

    processingRef.current=true;
    setProcessingId(`${request.source}:${request.id}`);
    setError("");
    setSuccessMessage("");
    setWhatsappDraft(null);

    try {
      const isHistory = request.request_type === "attendance_history_import";
      const response = await fetch(isHistory ? "/api/attendance-history-import" : "/api/approval-center", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isHistory
          ? { action, requestId: request.id, reviewNote: reviewNote || null }
          : { id: request.id, source: request.source, action, review_note: reviewNote || null, confirmed_debt: confirmedDebt }),
      });
      const data = await readJsonSafely(response) as ApiResponse;
      if (data.paymentRequired || response.status === 409) {
        setConfirmedActivation(null);
        await loadRequests();
      }
      if (!response.ok || !data.ok) throw new Error(data.details || data.error || "İşlem tamamlanamadı.");
      setConfirmedActivation(null);
      setSuccessMessage(data.message || (action === "approve" ? "Talep onaylandı." : "Talep reddedildi."));
      await loadRequests();
      const whatsappMessage = data.suggested_message || request.suggested_message;
      if (action === "approve" && canNotifyApproval(request) && request.recipient_phone && whatsappMessage) {
        setWhatsappDraft({ ...request, suggested_message: whatsappMessage, student_id: data.student_id ?? request.student_id });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "İşlem sırasında hata oluştu.");
    } finally {
      processingRef.current=false;
      setProcessingId(null);
    }
  }

  function renderWhatsApp(request: ApprovalRequest, isDraft = false) {
    const message = request.suggested_message;
    if (!request.student_id || !message || !canNotifyApproval(request)) return null;
    const key = `${request.source}:${request.id}`;
    const savedStatus = allRequests.find(item => item.id === request.id && item.source === request.source)?.whatsapp_status;
    const opened = savedStatus === "opened" || whatsappOpened[key];
    const phone = request.recipient_phone ?? "";
    const url = new URL(createWhatsAppUrl(phone, message));
    const recipient = url.pathname.slice(1);
    const canOpen = /^\d{10,15}$/.test(recipient);
    const status = savedStatus === "sent" ? "Mesaj gönderildi olarak kaydedildi"
      : opened ? "WhatsApp açıldı · Gönderim onayı bekleniyor"
      : savedStatus === "unknown" ? "Mesaj durumu alınamadı" : "Mesaj olarak gönderilmedi";

    async function confirmSent() {
      if (!window.confirm("Mesajı WhatsApp üzerinden gönderdiniz mi?")) return;
      setConfirmingWhatsApp(true);
      setError("");
      try {
        const response = await fetch("/api/whatsapp-interactions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            studentId: request.student_id, recipient, message, sourcePath: "/onay-merkezi",
            queueEvent: "confirmed", interactionId: request.id, approvalSource: request.source,
            templateTitle: "Talep onayı · WhatsApp bilgilendirmesi",
          }),
        });
        const result = await readJsonSafely(response);
        if (!response.ok || !result.ok || result.status !== "sent") {
          throw new Error(result.message || "Gönderim durumu kaydedilemedi.");
        }
        setAllRequests(items => items.map(item => item.id === request.id && item.source === request.source
          ? { ...item, whatsapp_status: "sent" } : item));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Gönderim durumu kaydedilemedi.");
      } finally {
        setConfirmingWhatsApp(false);
      }
    }

    return <section className={isDraft ? "alert" : "requestReason"} aria-label="WhatsApp bilgilendirme">
      <strong>{status}</strong>
      {savedStatus !== "sent" && <>
        <p style={{ whiteSpace: "pre-wrap" }}>{message}</p>
        <div className={isDraft ? undefined : "requestActions"} style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {canOpen && <a className="approveButton" href={url.href} target="_blank" rel="noopener noreferrer"
            data-whatsapp-student-id={request.student_id} data-approval-request-id={request.id}
            data-approval-source={request.source} onClick={() => setWhatsappOpened(items => ({ ...items, [key]: true }))}>
            WhatsApp’ta Gönder
          </a>}
          {opened && canOpen && <button className="secondaryButton" type="button" disabled={confirmingWhatsApp}
            onClick={() => void confirmSent()}>Gönderildi Olarak Kaydet</button>}
          {isDraft && <button className="secondaryButton" type="button" onClick={() => setWhatsappDraft(null)}>Daha Sonra</button>}
        </div>
        <small>{canOpen ? "Mesajı WhatsApp’ta gönderin, ardından burada gönderimi kaydedin."
          : "Geçerli WhatsApp numarası için öğrenci dosyasını kontrol edin."}</small>
      </>}
    </section>;
  }

  function clearFilters() {
    setCategoryFilter("all");
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setCriticalOnly(false);
  }

  return (
    <main className="approvalPage" data-dossier={!!initialStudentId}>
      <div className="approvalContainer">
        <header className="approvalHeader">
          <div>
            <h1>Onay Merkezi</h1>
            <span>Öğrenci, kayıt, ödeme ve diğer modüllerden gelen talepleri inceleyin.</span>
          </div>
          <div className="headerActions">
            {initialStudentId && <Link href={`/ogrenciler/${encodeURIComponent(initialStudentId)}#islem-gecmisi`}>‹ Öğrenci dosyası</Link>}
            <Link href="/">Ana Sayfa</Link>
            <Link href="/ayarlar/onay-merkezi">Onay Ayarları</Link>
          </div>
        </header>

        <section className="summaryGrid" aria-label="Talep özeti">
          {[STATUS_OPTIONS[4], ...STATUS_OPTIONS.slice(0, 4)].map(item => (
            <button key={item.key} type="button" className={`summaryCard ${item.key}`} aria-pressed={statusFilter === item.key} onClick={() => { setStatusFilter(item.key); setCategoryFilter("all"); }}>
              <span className="summaryIcon" aria-hidden="true">{{ all: "▦", pending: "◷", approved: "✓", rejected: "×", cancelled: "−" }[item.key]}</span>
              <div><span>{item.key === "all" ? "Toplam Talep" : item.label}</span><strong>{globalCounts[item.key === "all" ? "total" : item.key]}</strong></div>
            </button>
          ))}
        </section>

        <section className="statusTabs" aria-label="Talep durumları">
          {[STATUS_OPTIONS[4], ...STATUS_OPTIONS.slice(0, 4)].map((item) => {
            const count = item.key === "pending" ? globalCounts.pending
              : item.key === "approved" ? globalCounts.approved
              : item.key === "rejected" ? globalCounts.rejected
              : item.key === "cancelled" ? globalCounts.cancelled
              : globalCounts.total;
            return <button key={item.key} type="button" aria-pressed={statusFilter===item.key} className={statusFilter === item.key ? "active" : ""} onClick={() => { setStatusFilter(item.key); setCategoryFilter("all"); }}>{item.label}<span>{count}</span></button>;
          })}
        </section>

        {focused?<div className="alert" role="status" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><span>{initialStudentId ? "Bu öğrencinin talepleri" : "Bildirimdeki işlem gösteriliyor."}</span><button type="button" className="approveButton" onClick={()=>{setFocused(false);setStatusFilter(defaultStatus);clearFilters();setSelectedId(null)}}>▦ Tüm Talepleri Göster</button></div>:null}
        {error ? <div className="alert error" role="alert">{error}</div> : null}
        {successMessage ? <div className="alert success" role="status">{successMessage}</div> : null}
        {whatsappDraft && renderWhatsApp(whatsappDraft, true)}

        <div className="approvalWorkspace">
          <section className="approvalQueue" aria-label="Onay talepleri">
        <section className="filterCard">
          <div className="searchField"><span>⌕</span><input aria-label="Onay taleplerinde ara" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Öğrenci, talep no, işlem, personel veya açıklama ara..." /></div>
          <label><span>Başlangıç</span><input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} /></label>
          <label><span>Bitiş</span><input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} /></label>
          <label className="criticalToggle"><input type="checkbox" checked={criticalOnly} onChange={(e) => setCriticalOnly(e.target.checked)} /><span>Yalnız kritik ({categoryCounts.critical})</span></label>
          <label><span>Talep kategorisi</span><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value as CategoryFilter)}>
            {CATEGORY_OPTIONS.map(item => <option key={item.key} value={item.key}>{item.label} ({categoryCounts[item.key]})</option>)}
          </select></label>
          <button type="button" className="secondaryButton" onClick={clearFilters}>Filtreleri Temizle</button>
          <button type="button" className="refreshButton" disabled={loading} onClick={() => void loadRequests()}>{loading ? "Yükleniyor..." : "Yenile"}</button>
        </section>

            {loading ? (
              <div className="emptyCard" role="status">Onay talepleri yükleniyor...</div>
            ) : pageRequests.length === 0 ? (
              <div className="emptyCard"><strong>Kayıt bulunmuyor</strong><p>Seçili filtrelere uygun talep bulunamadı.</p></div>
            ) : (
              <>
                <div className="approvalColumns" aria-hidden="true"><span>Öğrenci / İşlem</span><span>Talep Türü</span><span>Talep Tarihi</span><span>Durum</span></div>
                <ul className="approvalRows">
                  {pageRequests.map(request => {
                    const key = `${request.source}:${request.id}`;
                    const name = getStudentName(request);
                    return (
                      <li key={key}>
                        <button type="button" className={`approvalRow requestCard ${request.priority === "critical" ? "critical" : ""}`} aria-pressed={selectedRequest === request} onClick={() => {
                          setConfirmedActivation(null);
                          setSelectedId(key);
                          if (window.matchMedia?.("(max-width:860px)").matches) {
                            document.getElementById("approval-detail-title")?.scrollIntoView({ block: "start" });
                          }
                        }}>
                          <span className="rowIdentity"><span className="studentInitials" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toLocaleUpperCase("tr-TR")}</span><span><strong className="subject">{name}</strong>{request.student?.guardian_name && <small>Veli · {request.student.guardian_name}</small>}</span></span>
                          <span className="moduleBadge"><CategoryIcon category={request.category}/>{getRequestLabel(request)}</span>
                          <span className="rowDate">{formatDate(request.requested_at || request.created_at)}</span>
                          <span className={statusClass(request.status)}>{statusLabel(request.status)}</span>
                          <span className="requestPreview">
                            {request.requested_by_name && <span><b>Talep eden</b> {request.requested_by_name}</span>}
                            {(request.reason || request.description) && <span><b>Gerekçe</b> {request.reason || request.description}</span>}
                            <strong>{selectedRequest === request ? "Ayrıntılara git" : "İncele"} →</strong>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <footer className="approvalPagination">
                  <span>Toplam {visibleRequests.length} talep</span>
                  <div>
                    <button type="button" aria-label="Önceki sayfa" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>‹</button>
                    <span>{currentPage} / {pageCount}</span>
                    <button type="button" aria-label="Sonraki sayfa" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>›</button>
                  </div>
                  <label>Sayfa başına <select value={pageSize} onChange={event => setPageSize(Number(event.target.value))}>{[10, 25, 50].map(size => <option key={size}>{size}</option>)}</select></label>
                </footer>
              </>
            )}
          </section>

          <aside className="approvalDetail" aria-labelledby="approval-detail-title">
            <header><h2 id="approval-detail-title">Talep Detayı</h2>
              {selectedRequest && <span className={statusClass(selectedRequest.status)}>{statusLabel(selectedRequest.status)}</span>}
            </header>
            {selectedRequest ? (
              <>
                <h3>{selectedRequest.student_id ? <Link href={`/ogrenciler/${selectedRequest.student_id}`}>{getStudentName(selectedRequest)}</Link> : getStudentName(selectedRequest)}</h3>
                {selectedRequest.student?.guardian_name && <p>Veli · {selectedRequest.student.guardian_name}</p>}
                <dl>
                  <div><dt>Talep Türü</dt><dd>{getRequestLabel(selectedRequest)}</dd></div>
                  <div><dt>Talep Tarihi</dt><dd>{formatDate(selectedRequest.requested_at || selectedRequest.created_at)}</dd></div>
                  {selectedRequest.requested_by_name && <div><dt>Talep Eden</dt><dd>{selectedRequest.requested_by_name}</dd></div>}
                  {selectedRequest.reviewed_by_name && <div><dt>İşleyen</dt><dd>{selectedRequest.reviewed_by_name}</dd></div>}
                  {selectedRequest.reviewed_at && <div><dt>Karar Tarihi</dt><dd>{formatDate(selectedRequest.reviewed_at)}</dd></div>}
                  {typeof selectedRequest.lesson_count === "number" && <div><dt>Ders Sayısı</dt><dd>{selectedRequest.lesson_count}</dd></div>}
                  {isActivation && selectedRequest.status === "pending" && <>
                    <div><dt>Şube</dt><dd>{String(selectedRequest.metadata?.activation_branch ?? "Şube bilgisi yok")}</dd></div>
                    <div><dt>Grup</dt><dd>{String(selectedRequest.metadata?.activation_group ?? "Grup bilgisi yok")}</dd></div>
                    {canManageStudentRequests && <div><dt>Güncel önceki dönem borcu</dt><dd>{debt !== null ? `${debtLabel} TL` : "Tutar alınamadı"}</dd></div>}
                  </>}
                </dl>
                {(selectedRequest.reason || selectedRequest.description) && <div className="requestReason"><strong>Açıklama</strong><br/>{selectedRequest.reason || selectedRequest.description}</div>}
                {selectedRequest.metadata?.dated_plan_status === "missing" && <details className="legacyPlanNotice"><summary>Telafi planı kontrol edilmeli</summary><p>Bu eski onayın tarihli telafi planı bulunmuyor. Telafi adedini ve uygulanacağı dönemi kontrol edin.</p></details>}
                <div className="requestDetails">
                  {selectedRequest.staff_note && <p>Yönetici notu · {selectedRequest.staff_note}</p>}
                  {selectedRequest.review_note && <p>Karar notu · {selectedRequest.review_note}</p>}
                  {Array.from(new Set([...Object.keys(selectedRequest.old_values ?? {}), ...Object.keys(selectedRequest.new_values ?? {})])).map(key => (
                    <div className="diffRow" key={key}><span>{FIELD_LABELS[key] || `Ek işlem alanı (${key})`}</span><div><small>Mevcut durum</small><strong>{formatValue(selectedRequest.old_values?.[key])}</strong></div><div><small>İşlem sonrası</small><strong>{formatValue(selectedRequest.new_values?.[key])}</strong></div></div>
                  ))}
                </div>
                {!loading && selectedRequest.status === "pending" && (selectedRequest.source !== "student_status" || canManageStudentRequests) && (
                  <>
                  {selectedRequest.approval_block_reason && <p className="requestReason" role="status">
                    {selectedRequest.approval_block_reason}
                  </p>}
                  {isActivation && debt !== null && debt > 0 && <div className="requestReason" role={confirmingDebt ? "status" : undefined}>
                    Kursiyer aktife alınacak. {debtLabel} TL borç ödeme ekranında açık kalacak.
                  </div>}
                  <div className="requestActions">
                    {isActivation ? <button type="button" className="approveButton"
                      disabled={processingId !== null || debt === null}
                      onClick={() => {
                        if (debt !== null && debt > 0 && !confirmingDebt) {
                          setConfirmedActivation({ id: selectedRequest.id, debt });
                        } else {
                          void processRequest(selectedRequest, "approve", confirmingDebt && debt !== null ? debt : undefined);
                        }
                      }}>{processingId ? "İşleniyor..." : confirmingDebt ? "Borcu Açık Bırak ve Aktife Al" : "Onayla ve Aktife Al"}</button> :
                      <button type="button" className="approveButton" disabled={processingId !== null || Boolean(selectedRequest.approval_block_reason)} onClick={() => void processRequest(selectedRequest, "approve")}>{processingId ? "İşleniyor..." : selectedRequest.requested_status === "passive" ? "Onayla ve Pasife Al" : "Onayla"}</button>}
                    {confirmingDebt && <button type="button" className="secondaryButton" disabled={processingId !== null} onClick={() => setConfirmedActivation(null)}>Vazgeç</button>}
                    <button type="button" className="rejectButton" disabled={processingId !== null} onClick={() => void processRequest(selectedRequest, "reject")}>Reddet</button>
                    {canManageStudentRequests && (selectedRequest.source === "student_status" || selectedRequest.request_type === "enrollment_freeze" || selectedRequest.request_type === "individual_compensation") && <>
                      <button type="button" className="secondaryButton" disabled={processingId !== null} onClick={() => void processRequest(selectedRequest, "cancel")}>Talebi İptal Et</button>
                      <button type="button" className="secondaryButton" disabled={processingId !== null} onClick={() => void processRequest(selectedRequest, "note")}>{selectedRequest.staff_note ? "Notu Düzenle" : "Not Ekle"}</button>
                    </>}
                  </div>
                  </>
                )}
                {selectedRequest.status === "approved" && renderWhatsApp(selectedRequest)}
                <small className="approvalReference">Talep No · {selectedRequest.id}</small>
              </>
            ) : <p>{loading ? "Talep yükleniyor." : "Görüntülenecek talep yok."}</p>}
          </aside>
        </div>
      </div>
    </main>
  );
}

