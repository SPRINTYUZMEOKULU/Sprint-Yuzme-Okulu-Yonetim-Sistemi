"use client";
import { sprintAgeLabel } from "@/lib/sprint-age";


import { Icons as SprintIcons } from "@/app/components/dashboard-icons";
import { packageMatchesCourse } from "@/lib/registrations/course-type";
import { formatDisplayDateTime, formatDisplayDate } from "@/lib/dates/display";
import Link from "next/link";
import { CONTACT_LABELS, contactResolved } from "@/lib/registrations/follow-up";
import RegistrationCloseRequest from "@/app/components/registration-close-request";
import { useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  archivePreRegistration,
  updatePreRegistration,
} from "./actions";

type Student = {
  id: string;
  student_number: string | null;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  phone: string | null;
  guardian_name: string | null;
  guardian_phone: string | null;
  preferred_days: string | null;
  preferred_time: string | null;
  swimming_level: string | null;
  registration_source: string | null;
  registration_note: string | null;
  created_at: string;
  branch_id: string | null;
  preferred_group_id: string | null;
  preferred_package_id: string | null;
  status: string;
};

type Branch = { id: string; name: string };

type Group = {
  id: string;
  name: string;
  branch_id: string | null;
  course_type: string | null;
  is_active: boolean | null;
};

type Package = {
  id: string;
  name: string;
  lesson_count: number | null;
  price: number | null;
  is_active: boolean | null;
  course_type: string | null;
};

type Consent = {
  student_id: string;
  registration_for: string | null;
  health_declaration: boolean | null;
  health_note: string | null;
  rules_accepted: boolean | null;
  whatsapp_permission: boolean | null;
  contact_request: string | null;
  rules_version: string | null;
  form_version: string | null;
  accepted_at: string | null;
  ip_address: string | null;
  user_agent: string | null;
  form_snapshot: unknown;
};

type Activity = {
  student_id: string;
  activity_type: string | null;
  title: string | null;
  description: string | null;
  new_value: unknown;
  source_type: string | null;
  performed_at: string | null;
};

type DetailTab = "current" | "original" | "edit" | "history";
type MainTab = "pending" | "archive";
type ListFilter = "all" | "today" | "health";

function fmtDate(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return formatDisplayDateTime(new Date(value));
  } catch {
    return value;
  }
}

function fmtBirthDate(value: string | null | undefined) {
  if (!value) return "Belirtilmedi";
  try {
    return formatDisplayDate(value);
  } catch {
    return value;
  }
}

function ageFromBirthDate(
  value: string | null | undefined,
  referenceDate?: string | null | undefined
) {
  if (!value) return null;

  const birthParts = value.slice(0, 10).split("-").map(Number);
  if (birthParts.length !== 3 || birthParts.some((part) => !Number.isFinite(part))) {
    return null;
  }

  if (!referenceDate) return null;
  const [day, month, year] = formatDisplayDate(referenceDate).split(".").map(Number);
  if (!year || !month || !day) return null;

  const [birthYear, birthMonth, birthDay] = birthParts;
  let age = year - birthYear;
  const monthDelta = month - birthMonth;

  if (
    monthDelta < 0 ||
    (monthDelta === 0 && day < birthDay)
  ) {
    age -= 1;
  }

  return age >= 0 && age <= 120 ? age : null;
}

function ageLabel(
  value: string | null | undefined,
  referenceDate?: string | null | undefined
) {
  const age = ageFromBirthDate(value, referenceDate);
  return age === null ? "Belirtilmedi" : `${age} yaş`;
}

function yesNo(value: boolean | null | undefined) {
  return value ? "Evet ✓" : "Hayır";
}

function snapshotValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Evet ✓" : "Hayır";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function formatMoney(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 2,
  }).format(amount);
}

function contactLabel(value: string | null | undefined) {
  switch (value) {
    case "trial_lesson":
      return "Deneme dersi istiyor";
    case "call_me":
      return "Beni arayın";
    case "whatsapp_info":
      return "WhatsApp üzerinden bilgi";
    case "ready_to_start":
      return "Kayıt sonrası başlamak istiyor";
    case "need_information":
      return "Detaylı bilgi istiyor";
    default:
      return value || "Belirtilmedi";
  }
}

function getSnapshot(consent?: Consent | null) {
  if (!consent?.form_snapshot || typeof consent.form_snapshot !== "object") {
    return null;
  }
  return consent.form_snapshot as Record<string, any>;
}

function deviceSummary(userAgent: string | null | undefined) {
  if (!userAgent) return "Bilinmiyor";

  const ua = userAgent.toLowerCase();
  const device = ua.includes("iphone")
    ? "iPhone"
    : ua.includes("ipad")
    ? "iPad"
    : ua.includes("android")
    ? "Android cihaz"
    : ua.includes("macintosh")
    ? "Mac"
    : ua.includes("windows")
    ? "Windows bilgisayar"
    : "Cihaz";

  const browser = ua.includes("edg/")
    ? "Edge"
    : ua.includes("chrome/")
    ? "Chrome"
    : ua.includes("safari/")
    ? "Safari"
    : ua.includes("firefox/")
    ? "Firefox"
    : "Tarayıcı";

  return `${device} · ${browser}`;
}

function SubmitButton({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? "İşleniyor…" : children}
    </button>
  );
}

export default function PreRegistrationCenter({
  students,
  branches,
  groups,
  packages,
  consents,
  activities,
  initialSelectedId,
  initialMainTab,
  todayIds,
  renderedAt,
  initialFilter,
}: {
  students: Student[];
  branches: Branch[];
  groups: Group[];
  packages: Package[];
  consents: Consent[];
  activities: Activity[];
  initialSelectedId: string | null;
  initialMainTab: MainTab;
  todayIds: string[];
  renderedAt: string;
  initialFilter: ListFilter;
}) {
  const [mainTab, setMainTab] = useState<MainTab>(initialMainTab);
  const [listFilter, setListFilter] = useState<ListFilter>(initialFilter);
  const [detailTab, setDetailTab] = useState<DetailTab>("current");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId &&
      students.some((student) => student.id === initialSelectedId)
      ? initialSelectedId
      : null
  );

  const selected =
    students.find((student) => student.id === selectedId) || null;

  const [editBranchId, setEditBranchId] = useState(
    selected?.branch_id || ""
  );
  const [editGroupId, setEditGroupId] = useState(
    selected?.preferred_group_id || ""
  );
  const [editPackageId, setEditPackageId] = useState(
    selected?.preferred_package_id || ""
  );

  const branchMap = useMemo(
    () => new Map(branches.map((item) => [item.id, item.name])),
    [branches]
  );

  const groupMap = useMemo(
    () => new Map(groups.map((item) => [item.id, item.name])),
    [groups]
  );

  const packageMap = useMemo(
    () => new Map(packages.map((item) => [item.id, item.name])),
    [packages]
  );

  const consentByStudent = useMemo(() => {
    const map = new Map<string, Consent>();
    for (const consent of consents) {
      if (!map.has(consent.student_id)) map.set(consent.student_id, consent);
    }
    return map;
  }, [consents]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR");
    const phoneQuery = /^[+\d\s().-]+$/.test(q)
      ? q.replace(/\D/g,"").replace(/^(?:0090|90|0)(?=5)/,"")
      : "";
    const receivedToday = new Set(todayIds);

    return students.filter((student) => {
      const consent = consentByStudent.get(student.id);

      if (
        listFilter === "today" &&
        !receivedToday.has(student.id)
      ) {
        return false;
      }

      if (listFilter === "health" && !consent?.health_note?.trim()) {
        return false;
      }

      if (!q) return true;
      if (phoneQuery && [student.phone, student.guardian_phone].some(value =>
        value?.replace(/\D/g,"").includes(phoneQuery))) return true;
      // Success screens issued before student numbers were returned used a UUID prefix.
      if (/^spr-\d{4}-[a-f0-9]{10}$/.test(q)) {
        const year = new Date(consent?.accepted_at || student.created_at)
          .toLocaleDateString("tr-TR",{year:"numeric",timeZone:"Europe/Istanbul"});
        if (q === "spr-"+year+"-"+student.id.replace(/-/g,"").slice(0,10).toLowerCase()) return true;
      }

      const haystack = [
        student.student_number,
        student.first_name,
        student.last_name,
        student.phone,
        student.guardian_name,
        student.guardian_phone,
        student.branch_id ? branchMap.get(student.branch_id) : "",
        student.preferred_group_id
          ? groupMap.get(student.preferred_group_id)
          : "",
        student.preferred_package_id
          ? packageMap.get(student.preferred_package_id)
          : "",
        consent?.health_note,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("tr-TR");

      return haystack.includes(q);
    });
  }, [
    todayIds,
    students,
    search,
    listFilter,
    branchMap,
    groupMap,
    packageMap,
    consentByStudent,
  ]);

  const selectedConsent = selected
    ? consentByStudent.get(selected.id) || null
    : null;

  const requestPhone = (selected?.guardian_phone || selected?.phone || "").replace(/\D/g,"").replace(/^(?:0090|90|0)(?=5\d{9}$)/,"");
  const requestLink = selectedConsent?.whatsapp_permission && selectedConsent.contact_request === "whatsapp_info" && /^5\d{9}$/.test(requestPhone)
    ? "https://wa.me/90"+requestPhone+"?text="+encodeURIComponent("Merhaba, SPRİNT Yüzme Okulu’ndan yazıyoruz. Ön kayıt başvurunuzu aldık. Ders programı ve kontenjan hakkında bilgi vermek için size ulaşıyoruz.")
    : null;

  const selectedSnapshot = getSnapshot(selectedConsent);

  const selectedActivities = useMemo(
    () =>
      selected
        ? activities.filter((activity) => activity.student_id === selected.id)
        : [],
    [activities, selected]
  );

  const selectedEditGroup =
    groups.find((group) => group.id === editGroupId) || null;

  const editGroups = groups.filter((group) => {
    const isCurrent = group.id === selected?.preferred_group_id;
    const branchMatches = editBranchId ? group.branch_id === editBranchId : true;
    return branchMatches && (group.is_active !== false || isCurrent);
  });

  const [showOtherPackages, setShowOtherPackages] = useState(false);
  const editPackages = packages.filter((pack) => {
    const isCurrent = pack.id === selected?.preferred_package_id;
    const activeOk = pack.is_active !== false || isCurrent;
    const courseTypeOk =
      packageMatchesCourse(pack.course_type, selectedEditGroup?.course_type);
    return activeOk && (courseTypeOk || showOtherPackages || isCurrent);
  });

  function openStudent(id: string) {
    const student = students.find((item) => item.id === id);
    setSelectedId(id);
    setShowOtherPackages(false);
    setEditBranchId(student?.branch_id || "");
    setEditGroupId(student?.preferred_group_id || "");
    setEditPackageId(student?.preferred_package_id || "");
    setDetailTab("current");

    window.setTimeout(() => {
      document
        .getElementById("pre-registration-detail")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }

  function openEdit() {
    if (!selected) return;
    setEditBranchId(selected.branch_id || "");
    setEditGroupId(selected.preferred_group_id || "");
    setEditPackageId(selected.preferred_package_id || "");
    setDetailTab("edit");
  }

  return (
    <section id="pre-registration-center" className="preRegistrationCenter">
      <div className="preRegistrationTabs" role="tablist">
        <button
          type="button"
          className={mainTab === "pending" ? "active" : ""}
          onClick={() => {
            setMainTab("pending");
            setListFilter("all");
          }}
        >
          Bekleyen Ön Kayıtlar
          <span>{students.length}</span>
        </button>

        <button
          type="button"
          className={mainTab === "archive" ? "active" : ""}
          onClick={() => setMainTab("archive")}
        >
          Form Arşivi
          <span>{consents.length}</span>
        </button>
      </div>

      {mainTab === "pending" ? (
        <>
          <div className="preRegistrationToolbar">
            <div>
              <p>BAŞVURU LİSTESİ</p>
              <h2>Bekleyen Ön Kayıtlar</h2>
              <span>
                Öğrenci, veli, telefon, şube, grup, paket veya sağlık notunda arama yapabilirsiniz.
              </span>
            </div>

            <div className="preSearchWrap">
              <span>⌕</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Ön kayıt ara"
                placeholder="Başvuru no, öğrenci, veli veya telefon ara…"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Aramayı temizle"
                >
                  Temizle
                </button>
              )}
            </div>
          </div>

          <div className="preQuickFilters" aria-label="Ön kayıt hızlı filtreleri">
            <button
              type="button"
              className={listFilter === "all" ? "active" : ""}
              onClick={() => setListFilter("all")}
            >
              Tümü <span>{students.length}</span>
            </button>
            <button
              type="button"
              className={listFilter === "today" ? "active" : ""}
              onClick={() => setListFilter("today")}
            >
              Bugün Gelen
            </button>
            <button
              type="button"
              className={listFilter === "health" ? "active health" : "health"}
              onClick={() => setListFilter("health")}
            >
              Sağlık Notu
            </button>
          </div>

          <div className="preRegistrationGrid">
            {filteredStudents.map((student) => {
              const consent = consentByStudent.get(student.id);
              const branch = student.branch_id
                ? branchMap.get(student.branch_id) || "Şube bulunamadı"
                : "Şube seçilmedi";
              const group = student.preferred_group_id
                ? groupMap.get(student.preferred_group_id) || "Grup bulunamadı"
                : "Grup seçilmedi";
              const pack = student.preferred_package_id
                ? packageMap.get(student.preferred_package_id) ||
                  "Paket bulunamadı"
                : "Paket seçilmedi";
              const hasHealthNote = Boolean(consent?.health_note?.trim());

              return (
                <button
                  type="button"
                  key={student.id}
                  className={`preRegistrationCard ${
                    selectedId === student.id ? "selected" : ""
                  }`}
                  onClick={() => openStudent(student.id)}
                >
                  <div className="preCardTop">
                    <div>
                      <span className="preCardEyebrow">
                        {student.student_number || "ÖN KAYIT"}
                      </span>
                      <h3>
                        {student.first_name} {student.last_name} <span className="sprintAge">{sprintAgeLabel(student.birth_date)}</span>
                      </h3>
                    </div>

                    <div className="preCardBadges">
                      {consent?.contact_request === "trial_lesson" ? <span className="preFollowUpBadge">Deneme dersi talebi</span> : null}
                      {!contactResolved(consent, activities.filter(a=>a.student_id === student.id && a.activity_type === "contact_request_resolved")) ? <span className="preFollowUpBadge">{CONTACT_LABELS[consent!.contact_request!]}</span> : null}
                      {activities.find(a=>a.student_id === student.id && a.activity_type === "trial_lesson")?.new_value && (activities.find(a=>a.student_id === student.id && a.activity_type === "trial_lesson")!.new_value as {status?:string}).status === "planned" ? <span className="preFollowUpBadge">Deneme dersi planlandı</span> : null}
                      {hasHealthNote && (
                        <span className="preHealthBadge">Sağlık Notu</span>
                      )}
                      <span className="preStatus">Bekliyor</span>
                    </div>
                  </div>

                  <div className="preCardContact"><SprintIcons.users width={19} height={19} aria-hidden="true" />
                    <strong>
                      {student.guardian_name || "Yetişkin kayıt"}
                    </strong>
                    <span>
                      {student.guardian_phone ||
                        student.phone ||
                        "Telefon bulunmuyor"}
                    </span>
                  </div>

                  <div className="preCardRoute">
                    <div>
                      <span><SprintIcons.branch width={19} height={19} aria-hidden="true" /> Şube</span>
                      <strong>{branch}</strong>
                    </div>
                    <div>
                      <span><SprintIcons.group width={19} height={19} aria-hidden="true" /> Grup</span>
                      <strong>{group}</strong>
                    </div>
                    <div>
                      <span><SprintIcons.package width={19} height={19} aria-hidden="true" /> Paket</span>
                      <strong>{pack}</strong>
                    </div>
                  </div>

                  <div className="preCardBottom">
                    <span>
                      {fmtDate(consent?.accepted_at || student.created_at)}
                    </span>
                    <strong>Detayı Aç →</strong>
                  </div>
                </button>
              );
            })}

            {!filteredStudents.length && (
              <div className="preRegistrationEmpty">
                <strong>
                  {listFilter === "today"
                    ? "Bugün gelen ön kayıt bulunamadı."
                    : listFilter === "health"
                    ? "Sağlık notu bulunan ön kayıt bulunamadı."
                    : "Bekleyen ön kayıt bulunamadı."}
                </strong>
                <span>
                  {search
                    ? "Arama kriterini değiştirin."
                    : "Farklı bir filtre seçebilir veya yeni başvuruyu bekleyebilirsiniz."}
                </span>
              </div>
            )}
          </div>

          {selected && (
            <article
              id="pre-registration-detail"
              className="preRegistrationDetail"
            >
              <div className="preDetailHeader">
                <div>
                  <span className="preDetailKicker">ÖN KAYIT DETAYI</span>
                  <h2>
                    {selected.first_name} {selected.last_name}
                  </h2>
                  <p>
                    {selected.student_number ||
                      "Öğrenci numarası henüz yok"}{" "}
                    ·{" "}
                    {fmtDate(
                      selectedConsent?.accepted_at || selected.created_at
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  className="preCloseButton"
                  onClick={() => setSelectedId(null)}
                  aria-label="Detayı kapat"
                >
                  ×
                </button>
              </div>

              {requestLink && detailTab==="current" && <p style={{padding:"10px 14px",background:"#e6f8f4",borderRadius:12,fontSize:14}}>
                <a style={{fontWeight:750,color:"#006350"}} target="_blank" rel="noreferrer" href={requestLink}>WhatsApp yanıtını aç</a>
                {" · "}Mesajı WhatsApp’ta kontrol edip gönderin.
              </p>}
              <div className="preDetailTabs">
                <button
                  type="button"
                  className={detailTab === "current" ? "active" : ""}
                  onClick={() => setDetailTab("current")}
                >
                  Güncel Bilgiler
                </button>
                <button
                  type="button"
                  className={detailTab === "original" ? "active" : ""}
                  onClick={() => setDetailTab("original")}
                >
                  Orijinal Başvuru
                </button>
                <button
                  type="button"
                  className={detailTab === "edit" ? "active" : ""}
                  onClick={openEdit}
                >
                  Düzenle
                </button>
                <button
                  type="button"
                  className={detailTab === "history" ? "active" : ""}
                  onClick={() => setDetailTab("history")}
                >
                  İşlem Geçmişi
                  <span>{selectedActivities.length}</span>
                </button>
              </div>

              {detailTab === "current" && (
                <div className="preDetailBody">
                  <div className="preInfoGrid">
                    <Info label="Öğrenci / Katılımcı">
                      {selected.first_name} {selected.last_name}
                    </Info>
                    <Info label="Doğum Tarihi">
                      {fmtBirthDate(selected.birth_date)}
                    </Info>
                    <Info label="Yaş">
                      {ageLabel(
                        selected.birth_date,
                        selectedConsent?.accepted_at || selected.created_at
                      )}
                    </Info>
                    <Info label="Telefon">
                      {selected.phone || "Belirtilmedi"}
                    </Info>
                    <Info label="Veli">
                      {selected.guardian_name || "Yetişkin kayıt"}
                    </Info>
                    <Info label="Veli Telefonu">
                      {selected.guardian_phone || "Belirtilmedi"}
                    </Info>
                    <Info label="Şube">
                      {selected.branch_id
                        ? branchMap.get(selected.branch_id) || "—"
                        : "Belirtilmedi"}
                    </Info>
                    <Info label="Grup">
                      {selected.preferred_group_id
                        ? groupMap.get(selected.preferred_group_id) || "—"
                        : "Belirtilmedi"}
                    </Info>
                    <Info label="Paket">
                      {selected.preferred_package_id
                        ? packageMap.get(selected.preferred_package_id) || "—"
                        : "Belirtilmedi"}
                    </Info>
                    <Info label="Seviye">
                      {selected.swimming_level || "Belirtilmedi"}
                    </Info>
                    <Info label="Tercih Günleri">
                      {selected.preferred_days || "Belirtilmedi"}
                    </Info>
                    <Info label="Tercih Saati">
                      {selected.preferred_time || "Belirtilmedi"}
                    </Info>
                    <Info label="İletişim Tercihi">
                      {contactLabel(selectedConsent?.contact_request)}
                    </Info>
                  </div>

                  <HealthNotice
                    declaration={selectedConsent?.health_declaration}
                    note={selectedConsent?.health_note}
                  />

                  <div className="preNoteBox">
                    <span>Kayıt Notu</span>
                    <p>
                      {selected.registration_note || "Not bulunmuyor."}
                    </p>
                  </div>

                  <div className="preConsentStrip">
                    <div>
                      <span>Kurallar</span>
                      <strong>
                        {yesNo(selectedConsent?.rules_accepted)}
                      </strong>
                    </div>
                    <div>
                      <span>Sağlık Beyanı</span>
                      <strong>
                        {yesNo(selectedConsent?.health_declaration)}
                      </strong>
                    </div>
                    <div>
                      <span>WhatsApp</span>
                      <strong>
                        {yesNo(selectedConsent?.whatsapp_permission)}
                      </strong>
                    </div>
                  </div>

                  <div className="preActionFooter">
                    <div className="preDangerActions">
                      <RegistrationCloseRequest studentId={selected.id} name={`${selected.first_name} ${selected.last_name}`} action={archivePreRegistration}/>
                    </div>

                    <div className="prePrimaryActions">
                      <button
                        type="button"
                        className="printPreAction"
                        onClick={() => window.print()}
                      >
                        🖨 Çıktı Al
                      </button>

                      <button
                        type="button"
                        className="secondaryPreAction"
                        onClick={openEdit}
                      >
                        ✎ Bilgileri Düzenle
                      </button>

                      <Link
                        className="primaryPreAction"
                        href={`/kayit-tamamlama/${selected.id}`}
                      >
                        Kayda Aktar →
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              {detailTab === "original" && (
                <div className="preDetailBody">
                  <div className="preArchiveNotice">
                    <strong>Değiştirilemez Orijinal Form Kaydı</strong>
                    <span>
                      Bu bölüm başvurunun gönderildiği andaki elektronik
                      kayıttır. Sonradan yapılan düzenlemeler bu kaydı
                      değiştirmez.
                    </span>
                  </div>

                  <div className="preInfoGrid">
                    <Info label="Gönderim Tarihi">
                      {fmtDate(selectedConsent?.accepted_at)}
                    </Info>
                    <Info label="Kayıt Türü">
                      {selectedConsent?.registration_for === "adult"
                        ? "Yetişkin"
                        : "Çocuk"}
                    </Info>
                    <Info label="Kuralları Okudum / Kabul">
                      {yesNo(selectedConsent?.rules_accepted)}
                    </Info>
                    <Info label="Sağlık Beyanı">
                      {yesNo(selectedConsent?.health_declaration)}
                    </Info>
                    <Info label="WhatsApp İzni">
                      {yesNo(selectedConsent?.whatsapp_permission)}
                    </Info>
                    <Info label="İletişim Talebi">
                      {contactLabel(selectedConsent?.contact_request)}
                    </Info>
                    <Info label="Form Sürümü">
                      {selectedConsent?.form_version || "—"}
                    </Info>
                    <Info label="Kural Sürümü">
                      {selectedConsent?.rules_version || "—"}
                    </Info>
                  </div>

                  <HealthNotice
                    declaration={selectedConsent?.health_declaration}
                    note={selectedConsent?.health_note}
                    original
                  />

                  <div className="preTechnicalBox">
                    <div>
                      <span>IP Adresi</span>
                      <strong>
                        {selectedConsent?.ip_address || "Alınamadı"}
                      </strong>
                    </div>
                    <div>
                      <span>Cihaz / Tarayıcı</span>
                      <strong>
                        {deviceSummary(selectedConsent?.user_agent)}
                      </strong>
                    </div>
                    <details>
                      <summary>
                        Ham User-Agent bilgisini göster
                      </summary>
                      <code>
                        {selectedConsent?.user_agent || "Alınamadı"}
                      </code>
                    </details>
                  </div>

                  <SnapshotView snapshot={selectedSnapshot} />
                </div>
              )}

              {detailTab === "edit" && (
                <div className="preDetailBody">
                  <div className="preEditWarning">
                    Buradaki değişiklikler öğrencinin güncel ön kayıt
                    bilgilerini günceller. Orijinal form kaydı değişmez.
                    Her değişiklik işlem geçmişine otomatik kaydedilir.
                  </div>

                  <form
                    action={updatePreRegistration}
                    className="preEditForm"
                  >
                    <input
                      type="hidden"
                      name="student_id"
                      value={selected.id}
                    />

                    <div className="preEditGrid">
                      <label>
                        <span>Ad</span>
                        <input
                          name="first_name"
                          defaultValue={selected.first_name}
                          required
                        />
                      </label>

                      <label>
                        <span>Soyad</span>
                        <input
                          name="last_name"
                          defaultValue={selected.last_name}
                          required
                        />
                      </label>

                      <label>
                        <span>Doğum Tarihi</span>
                        <input
                          type="date"
                          name="birth_date"
                          defaultValue={selected.birth_date || ""}
                        />
                      </label>

                      <label>
                        <span>Telefon</span>
                        <input
                          name="phone"
                          defaultValue={selected.phone || ""}
                        />
                      </label>

                      <label>
                        <span>Veli Adı Soyadı</span>
                        <input
                          name="guardian_name"
                          defaultValue={selected.guardian_name || ""}
                        />
                      </label>

                      <label>
                        <span>Veli Telefonu</span>
                        <input
                          name="guardian_phone"
                          defaultValue={selected.guardian_phone || ""}
                        />
                      </label>

                      <label>
                        <span>Şube</span>
                        <select
                          name="branch_id"
                          value={editBranchId}
                          onChange={(event) => {
                            const value = event.target.value;
                            setEditBranchId(value);
                            setEditGroupId("");
                            setEditPackageId("");
                          }}
                        >
                          <option value="">Şube seçilmedi</option>
                          {branches.map((branch) => (
                            <option key={branch.id} value={branch.id}>
                              {branch.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label>
                        <span>Grup</span>
                        <select
                          name="preferred_group_id"
                          value={editGroupId}
                          onChange={(event) => {
                            setEditGroupId(event.target.value);
                            setEditPackageId("");
                          }}
                        >
                          <option value="">Grup seçilmedi</option>
                          {editGroups.map((group) => (
                            <option key={group.id} value={group.id}>
                              {group.name}
                              {group.is_active === false ? " · Pasif" : ""}
                            </option>
                          ))}
                        </select>
                        {editBranchId && !editGroups.length && (
                          <small>
                            Bu şubede seçilebilir grup bulunmuyor.
                          </small>
                        )}
                      </label>

                      <label><input type="checkbox" name="allow_cross_course_package" checked={showOtherPackages} onChange={event=>{setShowOtherPackages(event.target.checked);if(!event.target.checked)setEditPackageId("");}}/> Diğer kurs türü paketlerini göster · ders ve ücret kontrolü yaptım</label>
                      <label>
                        <span>Paket</span>
                        <select
                          name="preferred_package_id"
                          value={editPackageId}
                          onChange={(event) =>
                            setEditPackageId(event.target.value)
                          }
                        >
                          <option value="">Paket seçilmedi</option>
                          {editPackages.map((pack) => (
                            <option key={pack.id} value={pack.id}>
                              {pack.name}
                              {pack.lesson_count
                                ? ` · ${pack.lesson_count} ders`
                                : ""}
                              {pack.is_active === false ? " · Pasif" : ""}
                            </option>
                          ))}
                        </select>
                        {!editPackages.length ? <small role="status">Uygun paket tanımlı değil. Diğer kurs türü paketlerini gösterebilir veya Paketler sayfasından yeni paket ekleyebilirsiniz.</small> : null}
                        {selectedEditGroup?.course_type && (
                          <small>
                            Paketler “{selectedEditGroup.course_type}” kurs
                            türüne göre filtreleniyor.
                          </small>
                        )}
                      </label>

                      <label>
                        <span>Yüzme Seviyesi</span>
                        <input
                          name="swimming_level"
                          defaultValue={selected.swimming_level || ""}
                        />
                      </label>

                      <label>
                        <span>Tercih Günleri</span>
                        <input
                          name="preferred_days"
                          defaultValue={selected.preferred_days || ""}
                        />
                      </label>

                      <label>
                        <span>Tercih Saati</span>
                        <input
                          name="preferred_time"
                          defaultValue={selected.preferred_time || ""}
                        />
                      </label>

                      <label className="full">
                        <span>Kayıt Notu</span>
                        <textarea
                          name="registration_note"
                          rows={4}
                          defaultValue={selected.registration_note || ""}
                        />
                      </label>
                    </div>

                    <div className="preEditActions">
                      <button
                        type="button"
                        onClick={() => setDetailTab("current")}
                      >
                        Vazgeç
                      </button>
                      <SubmitButton>
                        Değişiklikleri Kaydet
                      </SubmitButton>
                    </div>
                  </form>
                </div>
              )}

              {detailTab === "history" && (
                <div className="preDetailBody">
                  <div className="preHistory">
                    {selectedActivities.map((activity, index) => (
                      <div
                        className="preHistoryItem"
                        key={`${activity.performed_at}-${index}`}
                      >
                        <div className="preHistoryDot" />
                        <div>
                          <div className="preHistoryTop">
                            <strong>
                              {activity.title || "İşlem kaydı"}
                            </strong>
                            <span>
                              {fmtDate(activity.performed_at)}
                            </span>
                          </div>
                          <p>
                            {activity.description ||
                              "Açıklama bulunmuyor."}
                          </p>
                          {activity.activity_type ===
                            "pre_registration_updated" && (
                            <ChangeDetails value={activity.new_value} />
                          )}
                        </div>
                      </div>
                    ))}

                    {!selectedActivities.length && (
                      <div className="preRegistrationEmpty">
                        <strong>Henüz işlem geçmişi yok.</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <section className="prePrintSheet" aria-hidden="true">
                <div className="prePrintHeader">
                  <div>
                    <span>SPRİNT YÜZME OKULU · SPRİNTOS</span>
                    <h1>Ön Kayıt Bilgi Formu</h1>
                  </div>
                  <div className="prePrintMeta">
                    <strong>{selected.student_number || "Ön Kayıt"}</strong>
                    <span>Başvuru: {fmtDate(selectedConsent?.accepted_at || selected.created_at)}</span>
                  </div>
                </div>

                <div className="prePrintSection">
                  <h2>Öğrenci / Katılımcı Bilgileri</h2>
                  <div className="prePrintGrid">
                    <PrintInfo label="Ad Soyad">{selected.first_name} {selected.last_name}</PrintInfo>
                    <PrintInfo label="Doğum Tarihi">{fmtBirthDate(selected.birth_date)}</PrintInfo>
                    <PrintInfo label="Yaş">{ageLabel(selected.birth_date, selectedConsent?.accepted_at || selected.created_at)}</PrintInfo>
                    <PrintInfo label="Telefon">{selected.phone || "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Veli">{selected.guardian_name || "Yetişkin kayıt"}</PrintInfo>
                    <PrintInfo label="Veli Telefonu">{selected.guardian_phone || "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="İletişim Tercihi">{contactLabel(selectedConsent?.contact_request)}</PrintInfo>
                  </div>
                </div>

                <div className="prePrintSection">
                  <h2>Kurs Planı</h2>
                  <div className="prePrintGrid">
                    <PrintInfo label="Şube">{selected.branch_id ? branchMap.get(selected.branch_id) || "Belirtilmedi" : "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Grup">{selected.preferred_group_id ? groupMap.get(selected.preferred_group_id) || "Belirtilmedi" : "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Paket">{selected.preferred_package_id ? packageMap.get(selected.preferred_package_id) || "Belirtilmedi" : "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Seviye">{selected.swimming_level || "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Tercih Günleri">{selected.preferred_days || "Belirtilmedi"}</PrintInfo>
                    <PrintInfo label="Tercih Saati">{selected.preferred_time || "Belirtilmedi"}</PrintInfo>
                  </div>
                </div>

                <div className={`prePrintHealth ${selectedConsent?.health_note?.trim() ? "attention" : ""}`}>
                  <span>SAĞLIK / ANTRENÖR BİLGİLENDİRMESİ</span>
                  <strong>{selectedConsent?.health_note?.trim() ? "Sağlıkla ilgili açıklama var" : "Ek sağlık açıklaması bulunmuyor"}</strong>
                  <p>{selectedConsent?.health_note?.trim() || (selectedConsent?.health_declaration ? "Sağlık beyanı onaylandı; ayrıca bir sağlık notu yazılmadı." : "Sağlıkla ilgili ek açıklama bildirilmedi.")}</p>
                </div>

                <div className="prePrintSection">
                  <h2>Kayıt Notu</h2>
                  <div className="prePrintNote">{selected.registration_note || "Not bulunmuyor."}</div>
                </div>

                <div className="prePrintSection">
                  <h2>Onaylar</h2>
                  <div className="prePrintConsent">
                    <div><span>Kurallar</span><strong>{yesNo(selectedConsent?.rules_accepted)}</strong></div>
                    <div><span>Sağlık Beyanı</span><strong>{yesNo(selectedConsent?.health_declaration)}</strong></div>
                    <div><span>WhatsApp</span><strong>{yesNo(selectedConsent?.whatsapp_permission)}</strong></div>
                  </div>
                </div>

                <div className="prePrintFooter">
                  <span>Bu çıktı SprintOS Ön Kayıt Merkezi üzerinden oluşturulmuştur.</span>
                  <span>Liste tarihi: {fmtDate(renderedAt)}</span>
                </div>
              </section>
            </article>
          )}
        </>
      ) : (
        <FormArchive
          consents={consents}
          students={students}
          branchMap={branchMap}
          groupMap={groupMap}
          packageMap={packageMap}
        />
      )}
    </section>
  );
}

function Info({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="preInfo">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

function PrintInfo({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="prePrintInfo">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}

function HealthNotice({
  declaration,
  note,
  original = false,
}: {
  declaration: boolean | null | undefined;
  note: string | null | undefined;
  original?: boolean;
}) {
  const clean = note?.trim();
  const hasNote = Boolean(clean);

  return (
    <div
      className={`preHealthNotice ${hasNote ? "attention" : "clear"}`}
      role={hasNote ? "alert" : undefined}
    >
      <div className="preHealthIcon">
        {hasNote ? "!" : "✓"}
      </div>
      <div>
        <span>
          {original
            ? "ORİJİNAL SAĞLIK / ANTRENÖR BİLGİLENDİRMESİ"
            : "SAĞLIK / ANTRENÖR BİLGİLENDİRMESİ"}
        </span>
        <strong>
          {hasNote
            ? "Başvuruda sağlıkla ilgili açıklama var"
            : "Ek sağlık açıklaması bulunmuyor"}
        </strong>
        <p>
          {hasNote
            ? clean
            : declaration
            ? "Sağlık beyanı onaylandı; ayrıca bir sağlık notu yazılmadı."
            : "Sağlıkla ilgili ek açıklama bildirilmedi."}
        </p>
      </div>
    </div>
  );
}

export function SnapshotView({
  snapshot,
}: {
  snapshot: Record<string, any> | null;
}) {
  if (!snapshot) {
    return (
      <div className="preRegistrationEmpty">
        <strong>Orijinal form snapshot kaydı bulunamadı.</strong>
      </div>
    );
  }

  return (
    <div className="preSnapshot">
      <h3>Başvurunun İlk Gönderildiği Hali</h3>
      <div className="preInfoGrid">
        <Info label="Ad Soyad">
          {snapshot.student?.first_name || "—"}{" "}
          {snapshot.student?.last_name || ""}
        </Info>
        <Info label="Doğum Tarihi">
          {fmtBirthDate(snapshot.student?.birth_date)}
        </Info>
        <Info label="Yaş">
          {ageLabel(
            snapshot.student?.birth_date,
            snapshot.technical?.accepted_at
          )}
        </Info>
        <Info label="Telefon">
          {snapshot.student?.phone || "—"}
        </Info>
        <Info label="Kayıt Türü">
          {snapshot.registration_for === "adult"
            ? "Yetişkin"
            : snapshot.registration_for === "child"
            ? "Çocuk"
            : "—"}
        </Info>
        <Info label="Veli">
          {snapshot.guardian?.full_name || "Yetişkin kayıt"}
        </Info>
        <Info label="Veli Telefonu">
          {snapshot.guardian?.phone || "—"}
        </Info>
        <Info label="Kurs Türü">
          {snapshot.course?.course_type || "—"}
        </Info>
        <Info label="Şube">
          {snapshot.course?.branch_name || "—"}
        </Info>
        <Info label="Grup">
          {snapshot.course?.group_name || "—"}
        </Info>
        <Info label="Paket">
          {snapshot.course?.package_name || "—"}
        </Info>
        <Info label="Paket Ders Sayısı">
          {snapshot.course?.package_lesson_count ?? "—"}
        </Info>
        <Info label="Paket Ücreti">
          {snapshot.course?.package_price === null ||
          snapshot.course?.package_price === undefined
            ? "—"
            : formatMoney(snapshot.course.package_price)}
        </Info>
        <Info label="Tercih Günleri">
          {snapshot.course?.preferred_days || "—"}
        </Info>
        <Info label="Tercih Saati">
          {snapshot.course?.preferred_time || "—"}
        </Info>
        <Info label="Seviye">
          {snapshot.course?.swimming_level || "—"}
        </Info>
        <Info label="İletişim Talebi">
          {contactLabel(snapshot.contact_request)}
        </Info>
      </div>

      {Array.isArray(snapshot.custom_responses) &&
        snapshot.custom_responses.some(
          (item: any) =>
            item?.value !== null &&
            item?.value !== undefined &&
            item?.value !== ""
        ) && (
          <div className="preSnapshot">
            <h3>Formda Doldurulan Ek Bilgiler</h3>
            <div className="preInfoGrid">
              {snapshot.custom_responses
                .filter(
                  (item: any) =>
                    item?.value !== null &&
                    item?.value !== undefined &&
                    item?.value !== ""
                )
                .map((item: any, index: number) => (
                  <Info
                    key={item?.field_id || item?.field_key || index}
                    label={
                      item?.field_label ||
                      item?.field_key ||
                      `Ek Bilgi ${index + 1}`
                    }
                  >
                    {snapshotValue(item?.value)}
                  </Info>
                ))}
            </div>
          </div>
        )}

      <div className="preNoteBox">
        <span>İlk Gönderilen Not</span>
        <p>{snapshot.note || "Not bulunmuyor."}</p>
      </div>
    </div>
  );
}

function ChangeDetails({ value }: { value: unknown }) {
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, any>;
  const changes = record.changes;
  if (!changes || typeof changes !== "object") return null;

  const labels: Record<string, string> = {
    first_name: "Ad",
    last_name: "Soyad",
    birth_date: "Doğum tarihi",
    phone: "Telefon",
    guardian_name: "Veli adı",
    guardian_phone: "Veli telefonu",
    branch_id: "Şube",
    preferred_group_id: "Grup",
    preferred_package_id: "Paket",
    swimming_level: "Yüzme seviyesi",
    preferred_days: "Tercih günleri",
    preferred_time: "Tercih saati",
    registration_note: "Kayıt notu",
  };

  return (
    <div className="preChangeList">
      {Object.entries(changes).map(([key, item]: [string, any]) => (
        <div key={key}>
          <strong>{labels[key] || key}</strong>
          <span>{String(item?.old ?? "—")}</span>
          <b>→</b>
          <span>{String(item?.new ?? "—")}</span>
        </div>
      ))}
    </div>
  );
}

function FormArchive({
  consents,
  students,
  branchMap,
  groupMap,
  packageMap,
}: {
  consents: Consent[];
  students: Student[];
  branchMap: Map<string, string>;
  groupMap: Map<string, string>;
  packageMap: Map<string, string>;
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const studentMap = useMemo(
    () => new Map(students.map((student) => [student.id, student])),
    [students]
  );

  return (
    <div className="preArchiveSection">
      <div className="preRegistrationToolbar">
        <div>
          <p>ELEKTRONİK KAYIT ARŞİVİ</p>
          <h2>Ön Kayıt Form Arşivi</h2>
          <span>
            Formun ilk gönderildiği an, sağlık notu, onaylar, IP ve cihaz
            bilgisi burada değiştirilemez kayıt olarak saklanır.
          </span>
        </div>
      </div>

      <div className="preArchiveList">
        {consents.map((consent, index) => {
          const student = studentMap.get(consent.student_id);
          const snapshot = getSnapshot(consent);

          const name = student
            ? `${student.first_name} ${student.last_name}`
            : `${snapshot?.student?.first_name || "Başvuru"} ${
                snapshot?.student?.last_name || ""
              }`;

          const isOpen = openIndex === index;
          const hasHealthNote = Boolean(consent.health_note?.trim());

          return (
            <article
              className={`preArchiveCard ${isOpen ? "open" : ""}`}
              key={`${consent.student_id}-${index}`}
            >
              <button
                type="button"
                className="preArchiveCardButton"
                onClick={() => setOpenIndex(isOpen ? null : index)}
              >
                <div>
                  <span className="preCardEyebrow">
                    {student?.student_number || "FORM KAYDI"}
                  </span>
                  <h3>{name}</h3>
                  <p>
                    {fmtDate(consent.accepted_at)}
                    {" · "}
                    {ageLabel(
                      snapshot?.student?.birth_date || student?.birth_date,
                      consent.accepted_at
                    )}
                  </p>
                </div>

                <div className="preArchiveBadges">
                  {hasHealthNote && (
                    <span className="health">Sağlık Notu !</span>
                  )}
                  <span className={consent.rules_accepted ? "ok" : "no"}>
                    Kurallar {consent.rules_accepted ? "✓" : "—"}
                  </span>
                  <span
                    className={
                      consent.whatsapp_permission ? "ok" : "no"
                    }
                  >
                    WhatsApp {consent.whatsapp_permission ? "✓" : "—"}
                  </span>
                  <b>{isOpen ? "Kapat ↑" : "Formu Gör ↓"}</b>
                </div>
              </button>

              {isOpen && (
                <div className="preArchiveExpanded">
                  <div className="preInfoGrid">
                    <Info label="Gönderim">
                      {fmtDate(consent.accepted_at)}
                    </Info>
                    <Info label="IP Adresi">
                      {consent.ip_address || "Alınamadı"}
                    </Info>
                    <Info label="Cihaz">
                      {deviceSummary(consent.user_agent)}
                    </Info>
                    <Info label="Form Sürümü">
                      {consent.form_version || "—"}
                    </Info>
                    <Info label="Kurallar Sürümü">
                      {consent.rules_version || "—"}
                    </Info>
                    <Info label="Kuralları Kabul">
                      {yesNo(consent.rules_accepted)}
                    </Info>
                    <Info label="Sağlık Beyanı">
                      {yesNo(consent.health_declaration)}
                    </Info>
                    <Info label="WhatsApp İzni">
                      {yesNo(consent.whatsapp_permission)}
                    </Info>
                  </div>

                  <HealthNotice
                    declaration={consent.health_declaration}
                    note={consent.health_note}
                    original
                  />

                  <SnapshotView snapshot={snapshot} />

                  {student && (
                    <div className="preActionFooter">
                      <button
                        type="button"
                        className="secondaryPreAction"
                        onClick={() => {
                          window.location.href = `/on-kayitlar?student=${encodeURIComponent(
                            student.id
                          )}`;
                        }}
                      >
                        Güncel Ön Kaydı Aç
                      </button>

                      <Link
                        className="primaryPreAction"
                        href={`/kayit-tamamlama/${student.id}`}
                      >
                        Kayda Aktar →
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {!consents.length && (
          <div className="preRegistrationEmpty">
            <strong>Henüz arşiv kaydı bulunmuyor.</strong>
          </div>
        )}
      </div>
    </div>
  );
}
