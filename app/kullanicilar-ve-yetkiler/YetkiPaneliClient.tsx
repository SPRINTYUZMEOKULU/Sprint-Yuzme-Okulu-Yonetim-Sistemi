"use client";

import { formatDisplayDateTime } from "@/lib/dates/display";
import {presets} from "./presets";
import {applyTemplateAction,syncBranchesAction,revokeSessionsAction} from "./actions";
import { useEffect, Fragment, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import PasswordField from "./password-field";
import {
  archiveAccountAction,
  changeStaffPasswordAction,
  createStaffAction,
  setAccountingPermissionsAction,
  setAllStaffPermissionsAction,
  setLoginEnabledAction,
  setStaffActiveAction,
  setStaffBranchesAction,
  setStaffPermissionAction,
  setSuperUserAction,
  updateStaffProfileAction,
  type ActionResult,
  type CreateStaffInput,
  type UserRole,
} from "./actions";

type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  last_sign_in_at: string | null;
};

type Staff = {
  id: string;
  auth_user_id: string | null;
  account_archived_at?: string|null;
  login_enabled: boolean;
  is_super_user: boolean;
  must_change_password: boolean;
  all_branches: boolean;
};

type Branch = {
  id: string;
  name: string;
  short_name: string | null;
};

type PermissionDefinition = {
  permission_key: string;
  module_key: string;
  label: string;
  description: string | null;
  sort_order: number | null;
};

type StaffBranch = {
  staff_id: string;
  branch_id: string;
};

type StaffPermission = {
  staff_id: string;
  permission_key: string;
  is_allowed: boolean;
};

type AuditLog = {
  id: string;
  actor_profile_id: string | null;
  actor_staff_id: string | null;
  module_key: string;
  action_key: string;
  action_label: string;
  entity_id: string | null;
  description: string | null;
  success: boolean;
  created_at: string;
};

export type YetkiPaneliClientProps = {
  profiles: Profile[];
  staffRows: Staff[];
  branches: Branch[];
  permissionDefinitions: PermissionDefinition[];
  staffBranches: StaffBranch[];
  staffPermissions: StaffPermission[];
  auditLogs: AuditLog[];
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Sistem Sahibi",
  admin: "Yönetici",
  branch_manager: "Şube Yöneticisi",
  registration_staff: "Kayıt Personeli",
  accounting: "Muhasebe",
  coach: "Eğitmen",
  guardian: "Veli",
};

const STAFF_ROLES: Array<[Exclude<UserRole, "owner">, string]> = [
  ["admin", "Yönetici"],
  ["branch_manager", "Şube Yöneticisi"],
  ["registration_staff", "Kayıt Personeli"],
  ["accounting", "Muhasebe"],
  ["coach", "Eğitmen"],
];

const MODULE_LABELS: Record<string, string> = {
  approvals: "Onaylar",
  auth: "Kimlik Doğrulama",
  system: "Sistem",
  dashboard: "Ana Sayfa",
  students: "Öğrenciler",
  preregistration: "Ön Kayıt",
  groups: "Gruplar",
  schedule: "Ders Programı",
  operations: "Operasyon Planı",
  attendance: "Yoklama",
  finance: "Muhasebe ve Ödemeler",
  staff: "Personel",
  accounts: "Giriş ve Güvenlik",
  permissions: "Yetkiler",
  reports: "Raporlar",
  branches: "Şubeler",
};

function foldTR(s:string){return s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i")}
function formatPhone(value?: string | null) {
  if (!value) return "—";
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("90")) digits = digits.slice(2);

  if (digits.length === 10) {
    return `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(
      6,
      8
    )} ${digits.slice(8)}`;
  }

  return value;
}

function formatDate(value?: string | null) {
  if (!value) return "Henüz kayıt yok";

  return formatDisplayDateTime(new Date(value));
}

function initials(name?: string | null) {
  const parts = String(name || "K").trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] || ""}${parts[parts.length - 1]?.[0] || ""}`.toUpperCase();
}

function Toast({
  toast,
  onClose,
}: {
  toast: { type: "success" | "error"; message: string } | null;
  onClose: () => void;
}) {
  if (!toast) return null;

  return (
    <div className="personnelToast" role={toast.type==="error"?"alert":"status"}
      style={{
        position: "fixed",
        right: 24,
        top: 88,
        zIndex: 1000,
        minWidth: 300,
        maxWidth: 440,
        borderRadius: 14,
        padding: "14px 16px",
        boxShadow: "0 18px 45px rgba(15,23,42,.18)",
        border:
          toast.type === "success"
            ? "1px solid #86efac"
            : "1px solid #fecaca",
        background: toast.type === "success" ? "#f0fdf4" : "#fef2f2",
        color: toast.type === "success" ? "#166534" : "#991b1b",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 14,
        fontWeight: 800,
      }}
    >
      <span>
        {toast.type === "success" ? "✓ " : "⚠ "}
        {toast.message}
      </span>

      <button
        onClick={onClose}
        type="button"
        style={{
          border: 0,
          background: "transparent",
          color: "inherit",
          cursor: "pointer",
          fontSize: 18,
        }}
      >
        ×
      </button>
    </div>
  );
}

export default function YetkiPaneliClient({viewerId,owner,
  profiles,
  initialProfileId,
  staffRows,
  branches,
  permissionDefinitions,
  staffBranches,
  staffPermissions,
  auditLogs,
}: YetkiPaneliClientProps & {viewerId:string;owner:boolean; initialProfileId?: string }) {
  const router = useRouter();
  const initialRows=profiles.filter(p=>!staffRows.some(s=>s.auth_user_id===p.id&&s.account_archived_at));
  const linkedProfile = initialRows.find((profile) => profile.id === initialProfileId);
  const [mobileDetail, setMobileDetail] = useState(Boolean(linkedProfile));
  const detailRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  function openDetails() {
    setMobileDetail(true);
    if (window.matchMedia("(max-width: 900px)").matches) requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({block:"start"});
      detailRef.current?.focus({preventScroll:true});
    });
  }
  function backToList() {
    remember("");
    setMobileDetail(false);
    requestAnimationFrame(() => {
      const selected=sidebarRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      (selected||sidebarRef.current)?.focus({preventScroll:true});
      (selected||sidebarRef.current)?.scrollIntoView({block:"center"});
    });
  }
  const [isPending, startTransition] = useTransition();

  const [selectedId, setSelectedId] = useState(linkedProfile?.id || initialRows[0]?.id || "");
  const [activeTab, setActiveTab] = useState<
    "genel" | "subeler" | "yetkiler" | "guvenlik" | "gecmis"
  >("genel");
  const storageKey="personnel:"+viewerId+":"+(initialProfileId||"list");
  useEffect(()=>{
    if(linkedProfile && window.performance.getEntriesByType?.("navigation")[0] && (window.performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).type!=="reload")return;
    try {
      const id=window.sessionStorage.getItem(storageKey+window.location.pathname);
      if(id&&initialRows.some(x=>x.id===id)){setSelectedId(id);setMobileDetail(true)}
    } catch {}
  },[storageKey]);
  function remember(id:string){
    try {window.sessionStorage.setItem(storageKey+window.location.pathname,id)} catch {}
  }
  const [deleted,setDeleted]=useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [summaryFilter, setSummaryFilter] = useState<
    "all" | "active" | "super" | "assigned"
  >("all");
  const [showCreate, setShowCreate] = useState(false);
  const dirty=useRef(false);
  const [exitTarget,setExitTarget]=useState<HTMLElement|null>(null);
  const warning=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(!showCreate){dirty.current=false;return}
    const unload=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue=""}};
    const guard=(e:MouseEvent)=>{
      if(!dirty.current||!(e.target instanceof window.Element)||e.target.closest(".draftWarning"))return;
      const dest=e.target.closest<HTMLElement>("a[href],button");
      if(!dest||dest.closest(".staffSteps")&&!dest.hasAttribute("data-cancel-draft"))return;
      if(!dest.matches("a[href],.personnelPersonCard,.personnelBack,[data-cancel-draft],[data-archive-list]"))return;
      if(dest.getAttribute("target")==="_blank"||e.ctrlKey||e.metaKey)return;
      e.preventDefault();e.stopPropagation();if(!isPending)setExitTarget(dest);
    };
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",guard,true);
    return ()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",guard,true)}
  },[showCreate,isPending]);
  useEffect(()=>{if(exitTarget)warning.current?.showModal?.()},[exitTarget]);
  const [createdAccount, setCreatedAccount] = useState<CreateStaffInput | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [localStaff, setLocalStaff] = useState(staffRows);
  const [localBranches, setLocalBranches] = useState(staffBranches);
  const [localPermissions, setLocalPermissions] = useState(staffPermissions);
  const [localProfiles, setLocalProfiles] = useState(profiles);

  useEffect(()=>{setLocalPermissions(staffPermissions);setLocalBranches(staffBranches);setLocalProfiles(profiles);setLocalStaff(staffRows)},[staffPermissions,staffBranches,profiles,staffRows]);

  const selectedStaff =
    localStaff.find((s) => s.auth_user_id === selectedId) ?? null;

  const filteredProfiles = useMemo(() => {
    const q = foldTR(search.trim());

    return localProfiles.filter((profile) => {
      if (roleFilter && profile.role !== roleFilter) return false;

      const staff = localStaff.find(
        (row) => row.auth_user_id === profile.id
      );

      if(Boolean(staff?.account_archived_at)!==deleted)return false;
      if (summaryFilter === "active" && !profile.is_active) return false;
      if (
        summaryFilter === "super" &&
        profile.role !== "owner" &&
        !staff?.is_super_user
      ) {
        return false;
      }
      if (
        summaryFilter === "assigned" &&
        !staff?.all_branches &&
        !localBranches.some((row) => row.staff_id === staff?.id)
      ) {
        return false;
      }
      if (!q) return true;

      const haystack = foldTR([
        profile.full_name,
        profile.phone,
        profile.email,
        ROLE_LABELS[profile.role],
      ]
        .filter(Boolean)
        .join(" "));

      return haystack.includes(q) || (/^[+\d ()-]+$/.test(q)&&q.replace(/\D/g,"").length>=3&&String(profile.phone||"").replace(/\D/g,"").includes(q.replace(/\D/g,"").replace(/^0/,"")));
    });
  }, [
    localProfiles,
    localStaff,
    localBranches,
    search,
    roleFilter,
    summaryFilter,deleted,
  ]);

  const selectedProfile=filteredProfiles.find(p=>p.id===selectedId)??null;
  const selectedBranchIds = useMemo(() => {
    if (!selectedStaff) return [];
    return localBranches
      .filter((x) => x.staff_id === selectedStaff.id)
      .map((x) => x.branch_id);
  }, [localBranches, selectedStaff]);

  const permissionMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (!selectedStaff) return map;

    localPermissions
      .filter((x) => x.staff_id === selectedStaff.id)
      .forEach((x) => map.set(x.permission_key, Boolean(x.is_allowed)));

    return map;
  }, [localPermissions, selectedStaff]);

  const selectedLogs = useMemo(() => {
    if (!selectedProfile) return [];
    return auditLogs.filter(
      (log) =>
        log.actor_profile_id === selectedProfile.id ||
        (!!selectedStaff && log.actor_staff_id === selectedStaff.id) ||
        log.entity_id === selectedProfile.id
    );
  }, [auditLogs, selectedProfile, selectedStaff]);

  const permissionsByModule = useMemo(() => {
    return permissionDefinitions.reduce<Record<string, PermissionDefinition[]>>(
      (acc, permission) => {
        const key = permission.module_key || "other";
        if (!acc[key]) acc[key] = [];
        acc[key].push(permission);
        return acc;
      },
      {}
    );
  }, [permissionDefinitions]);

  function showResult(result: ActionResult) {
    setToast({
      type: result.ok ? "success" : "error",
      message: result.message,
    });

    if (result.ok) {
      setTimeout(() => setToast(null), 3200);
    }
  }

  function runAction(
    action: () => Promise<ActionResult>,
    onOptimistic?: () => void,
    onRollback?: () => void,
    onSuccess?: (result: ActionResult) => void, skipRefresh=false
  ) {
    if (isPending) return;

    // Keep the last confirmed profile and branches until the server accepts the request.

    startTransition(async () => {
      let result:ActionResult;
      try {result=await action()} catch {
        onRollback?.();
        showResult({ok:false,message:"Sonuç doğrulanamadı. Tekrar işlem yapmadan önce listeyi yenileyin."});
        return;
      }

      if (!result.ok || result.queued) {
        onRollback?.();
      }

      showResult(result);

      if (result.ok) {
        if(!result.queued){onOptimistic?.();onSuccess?.(result);}
        router.refresh();
      }
    });
  }

  function ask(label:string,action:()=>Promise<ActionResult>){
    if(selectedProfile && window.confirm((selectedProfile.full_name||"Kullanıcı")+" — "+label))runAction(action);
  }
  function updateSelectedStaff(patch: Partial<Staff>) {
    if (!selectedStaff) return;
    setLocalStaff((prev) =>
      prev.map((s) => (s.id === selectedStaff.id ? { ...s, ...patch } : s))
    );
  }

  function updateSelectedProfile(patch: Partial<Profile>) {
    if (!selectedProfile) return;
    setLocalProfiles((prev) =>
      prev.map((p) => (p.id === selectedProfile.id ? { ...p, ...patch } : p))
    );
  }

  if (!localProfiles.length) {
    return (
      <div style={emptyPanelStyle}>
        Henüz personel bulunmuyor.
        <button
          type="button"
          onClick={() => {setCreatedAccount(null);setShowCreate(true);openDetails();}}
          style={primaryButton}
        >
          İlk Personeli Oluştur
        </button>
      </div>
    );
  }

  return (
    <div className="personnelUi" data-mobile-view={mobileDetail?"detail":"list"} onChangeCapture={e=>{if((e.target as Element).closest(".staffSteps"))dirty.current=true}}>
      {exitTarget&&<dialog ref={warning} className="draftWarning" aria-labelledby="draftTitle" onCancel={()=>setExitTarget(null)} style={{border:0,borderRadius:20,padding:24,width:"min(410px,88vw)",color:"#142946"}}>
        <h2 id="draftTitle" style={{fontSize:20}}>Kaydedilmemiş değişiklikleriniz var</h2>
        <p>Bu ekrandan ayrılırsanız girdiğiniz bilgiler kaybolacak.</p>
        <div style={{display:"grid",gap:10}}>
          <button type="button" style={primaryButton} onClick={()=>setExitTarget(null)}>Düzenlemeye devam et</button>
          <button type="button" style={{...secondaryButton,color:"#b42318"}} onClick={()=>{dirty.current=false;setExitTarget(null);setShowCreate(false);exitTarget.click()}}>Değişiklikleri sil</button>
        </div>
      </dialog>}
      <Toast toast={toast} onClose={() => setToast(null)} />

      {isPending ? (
        <div style={pendingBarStyle}>
          <span style={spinnerStyle} />
          İşlem yapılıyor...
        </div>
      ) : null}

      <section className="personnelStats" style={statsGridStyle}>
        <Stat
          title="Toplam Kullanıcı"
          value={localProfiles.filter(p=>!localStaff.some(s=>s.auth_user_id===p.id&&s.account_archived_at)).length}
          note="Personel ve portal hesapları"
          active={summaryFilter === "all"}
          onClick={() => (setDeleted(false),setSummaryFilter("all"))}
        />
        <Stat
          title="Aktif Kullanıcı"
          value={localProfiles.filter((x) => x.is_active).length}
          note="Aktif kullanıcı profili"
          active={summaryFilter === "active"}
          onClick={() => (setDeleted(false),setSummaryFilter("active"))}
        />
        <Stat
          title="Süper Kullanıcı"
          value={
            localProfiles.filter((profile) => profile.role === "owner" || localStaff.some((staff) => staff.auth_user_id === profile.id && !staff.account_archived_at && staff.is_super_user)).length
          }
          note="Tam erişim"
          active={summaryFilter === "super"}
          onClick={() => (setDeleted(false),setSummaryFilter("super"))}
        />
        <Stat
          title="Aktif Şube"
          value={branches.length}
          note="Atanan personeli göster"
          active={summaryFilter === "assigned"}
          onClick={() => (setDeleted(false),setSummaryFilter("assigned"))}
        />
      </section>

      <section className="personnelWorkspace" style={workspaceStyle}>
        <aside ref={sidebarRef} tabIndex={-1} className="personnelSidebar" style={sidebarStyle}>
          <div style={sidebarHeaderStyle}>
            <div>
              <div style={eyebrowStyle}>PERSONELLER</div>
              <strong style={{ fontSize: 17 }}>Kullanıcı Listesi</strong>
            </div>

            <button
              type="button"
              onClick={() => {setCreatedAccount(null);setShowCreate(true);openDetails();}}
              style={smallPrimaryButton}
            >
              + Yeni
            </button>
          </div>

          {owner&&<button data-archive-list type="button" style={primaryButton} onClick={()=>{remember("");setDeleted(!deleted);setSummaryFilter("all");setSearch("");setRoleFilter("");setSelectedId("");setShowCreate(false)}}>{deleted?"Kullanıcılara dön":"Silinenler ("+localStaff.filter(s=>s.account_archived_at).length+")"}</button>}
          <div style={filtersStyle}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Kullanıcı ara"
              placeholder="Ad, telefon veya e-posta ara..."
              style={inputStyle}
            />

            <select
              aria-label="Kullanıcı rolü"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={inputStyle}
            >
              <option value="">Tüm roller</option>
              {Object.entries(ROLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="personnelListSummary"><span>{filteredProfiles.length} kullanıcı listeleniyor</span>{search||roleFilter||summaryFilter!=="all"?<button type="button" onClick={()=>{setSearch("");setRoleFilter("");setSummaryFilter("all");}}>Kullanıcı filtrelerini temizle</button>:null}</div>
          <div className="personnelList" style={personListStyle}>
            {!filteredProfiles.length?<div className="personnelListEmpty">{deleted&&!search&&!roleFilter&&summaryFilter==="all"?<><strong>Silinenler boş</strong><span>Silinen hesaplar burada görünür.</span></>:<><strong>Kullanıcı bulunamadı</strong><span>Aramayı veya rol filtresini değiştirin.</span></>}</div>:null}
            {filteredProfiles.map((profile) => {
              const staff = localStaff.find(
                (row) => row.auth_user_id === profile.id
              );
              const branchCount = staff
                ? localBranches.filter((x) => x.staff_id === staff.id).length
                : 0;
              const permissionCount = staff
                ? localPermissions.filter(
                    (x) => x.staff_id === staff.id && x.is_allowed
                  ).length
                : 0;
              const active = selectedId === profile.id;

              return (
                <button
                  key={profile.id}
                  className="personnelPersonCard"
                  aria-pressed={active}
                  aria-label={`${profile.full_name||"İsimsiz kullanıcı"} bilgilerini aç`}
                  type="button"
                  onClick={() => {
                    setCreatedAccount(null);
                    remember(deleted?"":profile.id);setSelectedId(profile.id);
                    setActiveTab("genel");
                    setShowCreate(false);
                    openDetails();
                  }}
                  style={{
                    ...personCardStyle,
                    borderColor: active ? "#1769e8" : "#e2e8f0",
                    background: active ? "#eff6ff" : "#ffffff",
                  }}
                >
                  <div className="personnelAvatar" style={avatarStyle}>{initials(profile.full_name)}</div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="personnelPersonTop" style={personCardTopStyle}>
                      <strong className="personnelPersonName" style={personNameStyle}>
                        {profile.full_name || "İsimsiz Kullanıcı"}
                      </strong>
                      <span
                        style={
                          profile.is_active ? activeBadgeStyle : passiveBadgeStyle
                        }
                      >
                        {deleted?"Silindi":profile.is_active ? "Aktif" : "Pasif"}
                      </span>
                    </div>

                    <div style={personMetaStyle}>
                      {ROLE_LABELS[profile.role] || profile.role}
                    </div>

                    <div style={personMetaStyle}>
                      {formatPhone(profile.phone)}
                    </div>

                    <div className="personnelPersonStats" style={personTinyStatsStyle}>
                      {profile.role==="guardian"?<span>Veli / kursiyer portalı</span>:<>
                      <span>{staff?.all_branches ? "Tüm" : branchCount} Şube</span>
                      <span>{permissionCount} Yetki</span>
                      {staff?.is_super_user || profile.role === "owner" ? (
                        <span>★ Süper</span>
                      ) : null}
                      </>}
                    </div>
                  </div>

                  <span aria-hidden="true" className="personnelCardArrow" style={arrowStyle}>›</span>
                </button>
              );
            })}
          </div>
        </aside>

        <section ref={detailRef} tabIndex={-1} aria-label="Kullanıcı detayları" className="personnelDetail" style={detailPanelStyle}>
          <button className="personnelBack" type="button" onClick={backToList}><span aria-hidden="true">‹</span> Kullanıcı listesine dön</button>
          {createdAccount ? (
            <CreatedStaffReceipt
              account={createdAccount}
              onCreateAnother={() => {
                setCreatedAccount(null);
                setShowCreate(true);
              }}
              onFinish={() => {
                setCreatedAccount(null);
                setShowCreate(false);
                window.location.reload();
              }}
            />
          ) : showCreate ? (
            <CreateStaffPanel owner={owner}
              branches={branches}
              permissionDefinitions={permissionDefinitions}
              pending={isPending}
              onCancel={() => {
                backToList();setShowCreate(false);
                setCreatedAccount(null);
              }}
              onSubmit={(input) =>
                (!input.permissionKeys.some(k=>/^(system|accounts|permissions|finance|staff)\./.test(k))||window.confirm(input.fullName+" için hassas izinlerle hesap oluşturulsun mu?")) && runAction(
                  () => createStaffAction(input),
                  undefined,
                  undefined,
                  () => {
                    setCreatedAccount(input);
                    setShowCreate(false);
                  }
                )
              }
            />
          ) : selectedProfile && selectedStaff?.account_archived_at ? (
            <div style={{padding:24}}><h2>{selectedProfile.full_name}</h2><p>Silinen hesap · Giriş kapalı</p>
            {owner&&<button type="button" style={primaryButton} disabled={isPending} onClick={()=>runAction(()=>archiveAccountAction(selectedProfile.id,true),undefined,undefined,()=>{updateSelectedStaff({account_archived_at:null,login_enabled:false});setDeleted(false);setActiveTab("guvenlik")},true)}>Pasif olarak geri al</button>}</div>
          ) : selectedProfile?.role==="guardian" ? (
            <div className="personnelPortalNotice">
              <div style={eyebrowStyle}>VELİ / KURSİYER PORTALI</div>
              <h2>{selectedProfile.full_name||"Portal hesabı"}</h2>
              <p>Giriş, şifre, kursiyer bağlantısı ve mesaj işlemlerini bu hesabın veli dosyasından yönetin.</p>
              <p>Şube ve personel yetkileri veli portalında kullanılmaz.</p>
              <a href={`/veliler/${selectedProfile.id}`} className="personnelPortalLink">Veli dosyasını aç <span aria-hidden="true">›</span></a>
              <a href="/veliler/ogrenciden-olustur" className="personnelPortalSecondary">Portal hesap hazırlığı</a>
            </div>
          ) : selectedProfile ? (
            <Fragment key={selectedProfile.id}>
              <header className="personnelHeader" style={personHeaderStyle}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={bigAvatarStyle}>
                    {initials(selectedProfile.full_name)}
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 24 }}>
                      {selectedProfile.full_name || "İsimsiz Kullanıcı"}
                    </h2>
                    <div style={headerMetaStyle}>
                      {ROLE_LABELS[selectedProfile.role] || selectedProfile.role}
                      {" · "}
                      {formatPhone(selectedProfile.phone)}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {selectedStaff?.is_super_user ||
                  selectedProfile.role === "owner" ? (
                    <span style={superBadgeStyle}>★ Süper Kullanıcı</span>
                  ) : null}

                  {selectedStaff&&<span style={selectedProfile.is_active&&selectedStaff.login_enabled?activeLargeBadgeStyle:passiveLargeBadgeStyle}>{selectedProfile.is_active&&selectedStaff.login_enabled?"Giriş açık":"Giriş kapalı"}</span>}
                  <span
                    style={
                      selectedProfile.is_active
                        ? activeLargeBadgeStyle
                        : passiveLargeBadgeStyle
                    }
                  >
                    {selectedProfile.is_active ? "● Aktif" : "● Pasif"}
                  </span>
                </div>
              </header>

              <nav aria-label="Kullanıcı işlemleri" className="personnelTabs" style={tabsStyle}>
                {[
                  ["genel", "Genel Bilgiler"],
                  ["subeler", "Şubeler"],
                  ["yetkiler", "Yetkiler"],
                  ["guvenlik", "Giriş & Güvenlik"],
                  ["gecmis", "İşlem Geçmişi"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-current={activeTab===key?"page":undefined}
                    onClick={e=>{setActiveTab(key as typeof activeTab);if(window.innerWidth<=900)e.currentTarget.scrollIntoView({inline:"nearest",block:"nearest"})}}
                    style={{
                      ...tabButtonStyle,
                      ...(activeTab === key ? activeTabButtonStyle : {}),
                    }}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              <div className="personnelTabContent" style={tabContentStyle}>
              {selectedStaff&&viewerId!==selectedProfile.id&&selectedProfile.role!=="owner"&&<>

              {activeTab==="subeler"&&selectedProfile.role==="coach"&&<button type="button" style={secondaryButton} disabled={isPending} onClick={()=>ask("Aktif derslerdeki eksik şubeler mevcut erişimlere eklensin mi?",()=>syncBranchesAction(selectedProfile.id))}>Derslerden şubeleri eşitle</button>}
              {activeTab==="yetkiler"&&owner&&presets[selectedProfile.role]&&!selectedStaff.is_super_user&&<button type="button" disabled={isPending} style={secondaryButton} onClick={()=>ask("Standart izinlerin tümü şu listeyle değiştirilsin mi? "+permissionDefinitions.filter(d=>presets[selectedProfile.role].includes(d.permission_key)).map(d=>d.label).join(", "),()=>applyTemplateAction(selectedProfile.id))}>{ROLE_LABELS[selectedProfile.role]} şablonunu uygula</button>}
              </>}
                {activeTab === "genel" ? (
                  <GeneralTab
                    profile={selectedProfile}
                    staff={selectedStaff}
                    branchCount={
                      selectedStaff?.all_branches
                        ? branches.length
                        : selectedBranchIds.length
                    }
                    permissionCount={selectedProfile.role==="owner"||selectedStaff?.is_super_user?permissionDefinitions.length:[...permissionMap.values()].filter(Boolean).length}
                    pending={isPending||viewerId===selectedProfile.id||(!owner&&(selectedProfile.role==="admin"||!!selectedStaff?.is_super_user))}
                    onSave={(input) =>
                      runAction(
                        () => updateStaffProfileAction(input),
                        () =>
                          updateSelectedProfile({
                            full_name: input.fullName,
                            email: input.email || null,
                            phone: input.phone || null,
                            role: input.role,
                          }),
                        () => router.refresh()
                      )
                    }
                  />
                ) : null}

                {activeTab === "subeler" ? (
                  <BranchesTab
                    profile={selectedProfile}
                    staff={selectedStaff}
                    branches={branches}
                    selectedBranchIds={selectedBranchIds}
                    pending={isPending}
                    onSave={(ids, allBranches) => {
                      if(!window.confirm(selectedProfile.full_name+" için şube erişimi güncellensin mi?"))return;
                      const oldLinks = localBranches;
                      const staffId = selectedStaff?.id;

                      runAction(
                        () =>
                          setStaffBranchesAction(
                            selectedProfile.id,
                            ids,
                            allBranches
                          ),
                        () => {
                          if (!staffId) return;
                          const nextIds = allBranches
                            ? branches.map((b) => b.id)
                            : ids;

                          setLocalBranches((prev) => [
                            ...prev.filter((x) => x.staff_id !== staffId),
                            ...nextIds.map((branchId) => ({
                              staff_id: staffId,
                              branch_id: branchId,
                            })),
                          ]);

                          updateSelectedStaff({ all_branches: allBranches });
                        },
                        () => setLocalBranches(oldLinks)
                      );
                    }}
                  />
                ) : null}

                {activeTab === "yetkiler" ? (
                  <PermissionsTab key={selectedProfile.id} owner={owner} locked={viewerId===selectedProfile.id||!selectedStaff||(!owner&&(selectedProfile.role==="admin"||!!selectedStaff.is_super_user))}
                    profile={selectedProfile}
                    staff={selectedStaff}
                    permissionDefinitions={permissionDefinitions}
                    permissionMap={permissionMap}
                    pending={isPending}
                    onPermission={(k,v)=>{
                      const label=permissionDefinitions.find(d=>d.permission_key===k)?.label||k;
                      if(v&&["attendance.take","attendance.edit"].includes(k)&&!permissionMap.get("attendance.view")){
                        ask(label+" ile birlikte Yoklamayı Gör de açılsın mı?",async()=>{
                          const view=await setStaffPermissionAction(selectedProfile.id,"attendance.view",true);
                          if(!view.ok)return view;
                          if(view.queued)return {...view,message:"Görüntüleme izni onaya gönderildi. Onaydan sonra işlem iznini açın."};
                          const next=await setStaffPermissionAction(selectedProfile.id,k,true);
                          if(!next.ok)router.refresh();
                          return next.ok?next:{...next,message:"Görüntüleme açıldı. "+label+" açılamadı. "+next.message};
                        });
                      }else ask(label+(v?" açılsın mı?":" kapatılsın mı?"),()=>setStaffPermissionAction(selectedProfile.id,k,v));
                    }}
                    onSuperUser={v=>ask(v?"Tam erişim verilsin mi?":"Tam erişim kaldırılsın mı?",()=>setSuperUserAction(selectedProfile.id,v))}
                    onAll={v=>ask("Tüm standart izinler "+(v?"açılsın mı?":"kapatılsın mı?"),()=>setAllStaffPermissionsAction(selectedProfile.id,v))}
                    onAccounting={v=>ask("Tüm finans izinleri "+(v?"açılsın mı?":"kapatılsın mı?"),()=>setAccountingPermissionsAction(selectedProfile.id,v))}
                  />
                ) : null}

                {activeTab === "guvenlik" ? (
                  <SecurityTab key={selectedProfile.id} locked={viewerId===selectedProfile.id||!selectedStaff||(!owner&&(selectedProfile.role==="admin"||!!selectedStaff.is_super_user))}
                    profile={selectedProfile}
                    staff={selectedStaff}
                    pending={isPending}
                    onLoginEnabled={(enabled) => {
                      if(!window.confirm(selectedProfile.full_name+" için giriş "+(enabled?"açılsın mı?":"kapatılsın mı?")))return;
                      runAction(()=>setLoginEnabledAction(selectedProfile.id,enabled),undefined,undefined,()=>updateSelectedStaff({login_enabled:enabled}),true);
                    }}
                    onActive={(active) => {
                      if(!active&&!window.confirm(selectedProfile.full_name+" pasife alınsın mı? Sisteme giriş kapanacak."))return;
                      runAction(()=>setStaffActiveAction(selectedProfile.id,active),undefined,undefined,()=>{
                        updateSelectedStaff({login_enabled:false});
                        updateSelectedProfile({is_active:active});
                      },true);
                    }}
                    onPassword={(password) =>
                      runAction(
                        () =>
                          changeStaffPasswordAction(
                            selectedProfile.id,
                            password
                          ),
                        undefined,
                        undefined
                      )
                    }
                  />
                ) : null}

                {activeTab==="guvenlik"&&owner&&selectedStaff&&viewerId!==selectedProfile.id&&selectedProfile.role!=="owner"&&<div className="spSessions"><div><strong>Oturum yönetimi</strong><p>Bu kişinin bağlı cihazlarında yeniden giriş yapması gerekir.</p></div>{activeTab==="guvenlik"&&owner&&<button type="button" style={secondaryButton} disabled={isPending} onClick={()=>ask("Tüm cihazlardaki oturumlar sonlandırılsın mı? Mevcut erişim belirteçleri süreleri bitene kadar geçerli olabilir.",()=>revokeSessionsAction(selectedProfile.id))}>Tüm oturumları sonlandır</button>}</div>}
                {activeTab==="guvenlik"&&owner&&selectedStaff&&selectedProfile.id!==viewerId&&selectedProfile.role!=="owner"&&<div style={{padding:16,background:"#fff3f3",borderRadius:16}}>
                  <strong>Hesabı arşivle</strong><p>{selectedProfile.is_active?"Önce hesabı pasife alın. ":""}Geçmiş kayıtlar korunur. Silinenler’den geri alabilirsiniz.</p>
                  <button type="button" style={{...primaryButton,background:"#b42330",opacity:selectedProfile.is_active ? 0.55 : 1}} disabled={isPending||selectedProfile.is_active} onClick={()=>{
                    if(window.confirm(selectedProfile.full_name+" Silinenler’e taşınsın mı?"))runAction(()=>archiveAccountAction(selectedProfile.id,false),undefined,undefined,()=>{updateSelectedStaff({account_archived_at:new Date().toISOString(),login_enabled:false});setSelectedId("");backToList()},true)
                  }}>Silinenler’e taşı</button></div>}
                {activeTab === "gecmis" ? (
                  <HistoryTab logs={selectedLogs} />
                ) : null}
              </div>
            </Fragment>
          ) : (
            <div style={emptyPanelStyle}>Personel seçiniz.</div>
          )}
        </section>
      </section>


    </div>
  );
}

function Stat({
  title,
  value,
  note,
  active,
  onClick,
}: {
  title: string;
  value: number;
  note: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button className="personnelStat"
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={{
        ...statCardStyle,
        width: "100%",
        textAlign: "left",
        cursor: "pointer",
        borderColor: active ? "#1769e8" : "#e2e8f0",
        background: active
          ? "linear-gradient(145deg, #eff6ff 0%, #ffffff 100%)"
          : "#ffffff",
        boxShadow: active
          ? "0 12px 28px rgba(23, 105, 232, 0.13)"
          : "0 5px 18px rgba(15, 23, 42, 0.04)",
      }}
    >
      <span style={statTitleStyle}>{title}</span>
      <strong style={statValueStyle}>{value}</strong>
      <small style={statNoteStyle}>{active ? `✓ ${note}` : note}</small>
    </button>
  );
}

function GeneralTab({
  profile,
  staff,
  branchCount,
  permissionCount,
  pending,
  onSave,
}: {
  profile: Profile;
  staff: Staff | null;
  branchCount: number;
  permissionCount: number;
  pending: boolean;
  onSave: (input: {
    profileId: string;
    fullName: string;
    email?: string;
    phone?: string;
    role: Exclude<UserRole, "owner">;
  }) => void;
}) {
  const isOwner = profile.role === "owner";
  const [fullName, setFullName] = useState(profile.full_name || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [email, setEmail] = useState(profile.email || "");
  const [role, setRole] = useState(
    (profile.role === "owner" ? "admin" : profile.role) as Exclude<
      UserRole,
      "owner"
    >
  );

  return (
    <>
      <div data-personnel-grid style={infoGridStyle}>
        <Info label="Hesap Durumu" value={profile.is_active ? "Aktif" : "Pasif"} />
        <Info label="Şube Sayısı" value={String(branchCount)} />
        <Info label="Aktif Yetki" value={String(permissionCount)} />
        <Info
          label="Son Giriş"
          value={formatDate(profile.last_sign_in_at)}
        />
      </div>

      {isOwner ? (
        <div style={warningStyle}>
          Sistem Sahibi hesabının rolü ve temel erişimleri bu ekrandan
          değiştirilemez.
        </div>
      ) : (
        <div style={{ marginTop: 22 }}>
          <h3 style={sectionTitleStyle}>Personel Bilgileri</h3>

          <div data-personnel-form-grid style={formGridStyle}>
            <Field label="Ad Soyad">
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                style={inputStyle}
              />
            </Field>

            <Field label="Telefon">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="05436048006"
                style={inputStyle}
              />
            </Field>

            <Field label="E-posta">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                style={inputStyle}
              />
            </Field>

            <Field label="Görev / Rol">
              <select
                value={role}
                onChange={(e) =>
                  setRole(e.target.value as Exclude<UserRole, "owner">)
                }
                style={inputStyle}
              >
                {STAFF_ROLES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <button
            type="button"
            disabled={pending}
            onClick={() =>
              onSave({
                profileId: profile.id,
                fullName,
                email,
                phone,
                role,
              })
            }
            style={primaryButton}
          >
            {pending ? "Kaydediliyor..." : "Bilgileri Kaydet"}
          </button>
        </div>
      )}

      {staff?.must_change_password ? (
        <div style={noticeStyle}>
          Bu kullanıcı için ilk girişte şifre değişikliği öneriliyor.
        </div>
      ) : null}
    </>
  );
}

function BranchesTab({
  profile,
  staff,
  branches,
  selectedBranchIds,
  pending,
  onSave,
}: {
  profile: Profile;
  staff: Staff | null;
  branches: Branch[];
  selectedBranchIds: string[];
  pending: boolean;
  onSave: (branchIds: string[], allBranches: boolean) => void;
}) {
  const [selected, setSelected] = useState<string[]>(selectedBranchIds);
  const [allBranches, setAllBranches] = useState(Boolean(staff?.all_branches));

  if (profile.role === "owner") {
    return <div style={warningStyle}>Sistem Sahibi tüm şubelere erişebilir.</div>;
  }

  function toggleBranch(branchId: string) {
    const next = selected.includes(branchId)
      ? selected.filter((id) => id !== branchId)
      : [...selected, branchId];

    setSelected(next);
    setAllBranches(false);
    onSave(next, false);
  }

  function toggleAll() {
    const next = !allBranches;
    setAllBranches(next);
    setSelected(next ? branches.map((b) => b.id) : []);
    onSave(next ? branches.map((b) => b.id) : [], next);
  }

  return (
    <>
      <div data-personnel-section-header style={sectionHeaderStyle}>
        <div>
          <h3 style={sectionTitleStyle}>Çalışabileceği Şubeler</h3>
          <p style={sectionTextStyle}>
            Bir kutuya tıkladığınız anda seçim otomatik kaydedilir.
          </p>
        </div>

        <span style={autoSaveBadgeStyle}>✓ Otomatik Kayıt</span>
      </div>

      <button
        type="button"
        disabled={pending}
        onClick={toggleAll}
        style={{
          ...branchCardStyle,
          borderColor: allBranches ? "#1769e8" : "#dfe7f1",
          background: allBranches ? "#eff6ff" : "#fff",
        }}
      >
        <span>
          <strong>Tüm Şubeler</strong>
          <small style={branchHelpStyle}>Aktif tüm şubelere erişim</small>
        </span>

        <Switch active={allBranches} />
      </button>

      <div data-personnel-grid style={branchGridStyle}>
        {branches.map((branch) => {
          const active = allBranches || selected.includes(branch.id);

          return (
            <button
              key={branch.id}
              type="button"
              disabled={pending || allBranches}
              onClick={() => toggleBranch(branch.id)}
              style={{
                ...branchCardStyle,
                opacity: allBranches ? 0.7 : 1,
                borderColor: active ? "#1769e8" : "#dfe7f1",
                background: active ? "#f5f9ff" : "#fff",
              }}
            >
              <span>
                <strong>{branch.name}</strong>
                <small style={branchHelpStyle}>
                  {active ? "Erişim açık" : "Erişim kapalı"}
                </small>
              </span>

              <Switch active={active} />
            </button>
          );
        })}
      </div>
    </>
  );
}

function PermissionsTab({owner,locked,
  profile,
  staff,
  permissionDefinitions,
  permissionMap,
  pending,
  onPermission,
  onSuperUser,
  onAll,
  onAccounting,
}: {
  profile: Profile;
  staff: Staff | null;
  permissionDefinitions: PermissionDefinition[];
  permissionMap: Map<string, boolean>;
  pending: boolean;
  owner:boolean;locked:boolean;
  onPermission: (permissionKey: string, allowed: boolean) => void;
  onSuperUser: (enabled: boolean) => void;
  onAll: (allowed: boolean) => void;
  onAccounting: (allowed: boolean) => void;
}) {
  const [filter,setFilter]=useState("");
  const [mode,setMode]=useState("all");
  if (profile.role === "owner") {
    return <div style={warningStyle}>Sistem Sahibi tüm yetkilere sahiptir.</div>;
  }

  const groups = permissionDefinitions.reduce<
    Record<string, PermissionDefinition[]>
  >((acc, permission) => {
    const key = permission.module_key || "other";
    if (!acc[key]) acc[key] = [];
    acc[key].push(permission);
    return acc;
  }, {});

  const superUser =
    Boolean(staff?.is_super_user) ||
    permissionMap.get("system.superuser") === true;

  const attendanceConflict=!superUser&&!permissionMap.get("attendance.view")&&!!(permissionMap.get("attendance.take")||permissionMap.get("attendance.edit"));
  const financeCount=permissionDefinitions.filter(d=>d.permission_key.startsWith("finance.")&&permissionMap.get(d.permission_key)).length;
  const enabled=(p:PermissionDefinition)=>superUser||permissionMap.get(p.permission_key)===true;
  const standard=permissionDefinitions.filter(p=>p.permission_key!=="system.superuser");
  const count=standard.filter(enabled).length;
  const needle=foldTR(filter.trim());
  const shown=Object.entries(groups).map(([key,list])=>({key,items:list.filter(p=>p.permission_key!=="system.superuser" && (mode==="all"||enabled(p)===(mode==="on")) && foldTR([MODULE_LABELS[key],p.label,p.description,p.permission_key].join(" ")).includes(needle))})).filter(g=>g.items.length);
  return (
    <div className="spPermissions">
      {attendanceConflict&&<div role="alert" className="spNote">Yoklama işlemi açık ancak görüntüleme kapalı. Yoklama izinlerini kontrol edin.</div>}
      {profile.role==="coach"&&(financeCount>0||superUser)&&<div className="spNote" role="status">Eğitmen hesabında {superUser?"tam erişim":financeCount+" finans izni"} var. Görev kapsamını kontrol edin.</div>}
      <div className="spAccessTitle"><strong>Modül izinleri</strong><span>{count} / {standard.length} açık</span></div>
      <progress aria-label="Açık standart izinler" value={count} max={standard.length||1}/>
      {locked?<p className="spNote">Bu hesabın izinlerini yalnızca görüntüleyebilirsiniz.</p>:superUser?<p className="spNote">Süper kullanıcı tüm modüllere erişir. Tek tek düzenlemek için önce tam erişimi kapatın.</p>:null}
      <div className="spFind"><input type="search" aria-label="Yetki ara" placeholder="Modül veya yetki ara" value={filter} onChange={e=>setFilter(e.target.value)}/>
      <div role="group" aria-label="İzin durumu">{[["all","Tümü"],["on","Açık"],["off","Kapalı"]].map(([v,label])=><button type="button" key={v} aria-pressed={mode===v} onClick={()=>setMode(v)}>{label}</button>)}</div></div>
      <div className="spResults" role="status">{shown.length} modül · {shown.reduce((n,g)=>n+g.items.length,0)} izin</div>
      {!shown.length&&<div className="spNote">Eşleşen izin yok. <button type="button" onClick={()=>{setFilter("");setMode("all")}}>Yetki filtrelerini temizle</button></div>}
      {shown.map(({key:moduleKey,items:permissions})=>(
        <details className="spModule" key={moduleKey+":"+mode+":"+Boolean(needle)} open={needle||mode!=="all"?true:undefined}>
          <summary><strong>{MODULE_LABELS[moduleKey]||moduleKey}</strong><span>{permissions.filter(enabled).length} / {permissions.length} açık</span></summary>
          <div style={permissionListStyle}>
            {permissions.map((permission) => {
              const active = superUser || permissionMap.get(permission.permission_key) === true;

              return (
                <button
                  key={permission.permission_key}
                  type="button"
                  aria-pressed={active}
                  disabled={pending||locked||superUser||(!owner&&/^(accounts|permissions|staff|system)\./.test(permission.permission_key))}
                  onClick={() =>
                    onPermission(permission.permission_key, !active)
                  }
                  style={{
                    ...permissionRowStyle,
                    borderColor: active ? "#bfdbfe" : "#e2e8f0",
                    background: active ? "#f8fbff" : "#fff",
                  }}
                >
                  <span style={{ textAlign: "left" }}>
                    <strong>{permission.label}</strong>
                    {permission.description ? (
                      <small style={permissionHelpStyle}>
                        {permission.description}
                      </small>
                    ) : null}
                  </span>

                  <span style={permissionStateStyle}>
                    <span
                      style={{
                        color: active ? "#166534" : "#64748b",
                        fontSize: 11,
                        fontWeight: 900,
                      }}
                    >
                      {active ? "AÇIK" : "KAPALI"}
                    </span>
                    <Switch active={active} />
                  </span>
                </button>
              );
            })}
          </div>
        </details>
      ))}
      <details className="spModule spBatch"><summary>Toplu işlemler ve tam erişim</summary>
      <div data-personnel-grid style={quickGridStyle}>
        <QuickToggle
          title="Süper Kullanıcı"
          description="Tüm SprintOS modüllerine tam erişim sağlar."
          active={superUser}
          pending={pending||locked||!owner}
          onClick={() => onSuperUser(!superUser)}
        />

        <QuickDual
          title="Tüm Standart Yetkiler"
          description="Normal yetkilerin tamamını tek seferde yönet."
          pending={pending||locked||!owner}
          onOpen={() => onAll(true)}
          onClose={() => onAll(false)}
        />

        <QuickDual
          title="Muhasebe"
          description="Ödeme, kasa ve finansal yetkileri toplu yönet."
          pending={pending||locked||superUser}
          onOpen={() => onAccounting(true)}
          onClose={() => onAccounting(false)}
        />
      </div>

      </details>
      <details style={{...noticeStyle,marginBottom:12}}><summary>Tanımlı modül izinlerini önizle</summary>
      <p>Giriş durumu, rol ve şube kısıtları ayrıca uygulanır.</p>
      {Object.entries(groups).map(([k,list])=>{const active=list.filter(p=>superUser||permissionMap.get(p.permission_key));return active.length?<p key={k}><strong>{MODULE_LABELS[k]||k}</strong> · {active.map(p=>p.label).join(", ")}</p>:null})}</details>
    </div>
  );
}

function SecurityTab({
  profile,
  staff,
  pending,
  locked,onLoginEnabled,
  onActive,
  onPassword,
}: {
  profile: Profile;
  staff: Staff | null;
  pending: boolean;
  locked:boolean;
  onLoginEnabled: (enabled: boolean) => void;
  onActive: (active: boolean) => void;
  onPassword: (password: string) => void;
}) {
  const [password, setPassword] = useState("");
  const isOwner = profile.role === "owner";
  const loginEnabled = profile.is_active && (isOwner || !!staff?.login_enabled);

  return (
    <>
      <div data-personnel-grid className="accessSecurity" style={securityGridStyle}>
        <div style={securityCardStyle}>
          <div>
            <div style={securityLabelStyle}>Sisteme Giriş</div>
            <strong style={securityValueStyle}>
              {loginEnabled ? "Açık" : "Kapalı"}
            </strong>
            <p style={securityTextStyle}>
              Bu kişinin SprintOS hesabına giriş yapabilmesini kontrol eder.
            </p>
          </div>

          <button
            type="button"
            aria-label="Sisteme giriş" aria-pressed={loginEnabled} disabled={pending || isOwner || locked || !profile.is_active}
            onClick={() => onLoginEnabled(!loginEnabled)}
            style={cleanButtonStyle}
          >
            <Switch active={loginEnabled} />
          </button>
        </div>

        <div style={securityCardStyle}>
          <div>
            <div style={securityLabelStyle}>Hesap Durumu</div>
            <strong style={securityValueStyle}>
              {profile.is_active ? "Aktif" : "Pasif"}
            </strong>
            <p style={securityTextStyle}>
              Pasife alınca giriş kapanır. Yeniden etkinleştirince giriş iznini ayrıca açın.
            </p>
          </div>

          <button
            type="button"
            aria-label="Hesap durumu" aria-pressed={profile.is_active} disabled={pending || isOwner || locked}
            onClick={() => onActive(!profile.is_active)}
            style={cleanButtonStyle}
          >
            <Switch active={profile.is_active} />
          </button>
        </div>
      </div>

      <div data-personnel-grid className="spFacts" style={infoGridStyle}>
        <Info label="Telefon" value={formatPhone(profile.phone)} />
        <Info label="E-posta" value={profile.email || "—"} />
        <Info label="Son Giriş" value={formatDate(profile.last_sign_in_at)} />
        <Info
          label="İlk Girişte Şifre Değişimi"
          value={staff?.must_change_password ? "Gerekli" : "Tamamlandı"}
        />
      </div>

      {!isOwner && !locked ? (
        <div data-password-panel style={passwordPanelStyle}>
          <div>
            <h3 style={sectionTitleStyle}>Yeni / Geçici Şifre</h3>
            <p style={sectionTextStyle}>
              En az 8 karakterlik yeni bir geçici şifre tanımlayın.
            </p>
          </div>

          <PasswordField
            value={password}
            onChange={setPassword}
            disabled={pending}
            placeholder="Yeni geçici şifre"
          />

          <button
            type="button"
            disabled={pending || password.length < 8}
            onClick={() => {
              onPassword(password);
              setPassword("");
            }}
            style={primaryButton}
          >
            {pending ? "İşleniyor..." : "Şifreyi Değiştir"}
          </button>
        </div>
      ) : null}
    </>
  );
}

function HistoryTab({ logs: rows }: { logs: AuditLog[] }) {
  const [query,setQuery]=useState("");
  const [mod,setMod]=useState("");
  const logs=rows.filter(l=>(!mod||l.module_key===mod)&&[l.action_label,l.description,l.action_key,l.module_key,MODULE_LABELS[l.module_key],formatDate(l.created_at)].join(" ").toLocaleLowerCase("tr").includes(query.trim().toLocaleLowerCase("tr")));
  return (
    <>
      <div data-personnel-section-header style={sectionHeaderStyle}>
        <div>
          <h3 style={sectionTitleStyle}>İşlem Geçmişi</h3>
          <p style={sectionTextStyle}>
            Kurumun son 500 işlemi içindeki kullanıcı kayıtları.
          </p>
        </div>
        <span style={autoSaveBadgeStyle}>{logs.length} kayıt</span>
      </div>

      <div style={{display:"grid",gap:8,marginBottom:12}}>
      <input style={inputStyle} value={query} onChange={e=>setQuery(e.target.value)} placeholder="İşlem veya tarih ara" aria-label="İşlem veya tarih ara"/>
      <select style={inputStyle} aria-label="Geçmiş modülü" value={mod} onChange={e=>setMod(e.target.value)}><option value="">Tüm modüller</option>{Array.from(new Set(rows.map(l=>l.module_key))).map(k=><option key={k} value={k}>{MODULE_LABELS[k]||k}</option>)}</select></div>
      <div style={{...timelineStyle,overflowWrap:"anywhere"}}>
        {logs.map((log) => (
          <div key={log.id} style={timelineItemStyle}>
            <div style={timelineDotStyle} />
            <div style={{ flex: 1 }}>
              <div style={timelineTopStyle}>
                <strong>{log.action_label}</strong>
                <time style={timelineTimeStyle}>{formatDate(log.created_at)}</time>
              </div>

              {log.description ? (
                <div style={timelineDescriptionStyle}>{log.description}</div>
              ) : null}

              <div style={timelineMetaStyle}>
                {MODULE_LABELS[log.module_key] || log.module_key} · {log.action_key}
              </div>
            </div>
          </div>
        ))}

        {!logs.length ? (
          <div style={emptyPanelStyle}>Henüz işlem kaydı bulunmuyor.</div>
        ) : null}
      </div>
    </>
  );
}

function CreatedStaffReceipt({
  account,
  onCreateAnother,
  onFinish,
}: {
  account: CreateStaffInput;
  onCreateAnother: () => void;
  onFinish: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [whatsappOpened, setWhatsappOpened] = useState(false);
  const loginValue =
  account.phone?.trim() || account.email?.trim() || "";

function whatsappPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("90") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) {
    return `90${digits.slice(1)}`;
  }
  if (digits.length === 10) return `90${digits}`;
  return digits;
}

const whatsappNumber = whatsappPhone(account.phone || "");
  async function copyLogin() {
    const text = [
      "SPRİNT YÜZME OKULU · SprintOS",
      `Personel: ${account.fullName}`,
      `Görev: ${ROLE_LABELS[account.role] || account.role}`,
      `Kullanıcı: ${loginValue}`,
      `Geçici şifre: ${account.password}`,
      "İlk girişten sonra şifrenizi değiştiriniz.",
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  function sendWithWhatsApp() {
    if (!whatsappNumber) return;

    const message = [
      `Merhaba ${account.fullName},`,
      "",
      "SprintOS personel hesabınız oluşturulmuş ve yönetim tarafından onaylanmıştır. ✅",
      "",
      `Göreviniz: ${ROLE_LABELS[account.role] || account.role}`,
      `Kullanıcı bilginiz: ${loginValue}`,
      `Geçici şifreniz: ${account.password}`,
      "Panel giriş adresi: https://panel.larayuzmekursu.com",
      "",
      "İlk girişinizden sonra geçici şifrenizi değiştirmenizi rica ederiz.",
      "",
      "Sprint Yüzme Okulu · SprintOS",
    ].join("\n");

    window.open(
      `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );

    setWhatsappOpened(true);
    window.setTimeout(() => setWhatsappOpened(false), 3000);
  }

  return (
    <div data-create-panel style={{ padding: 24 }}>
      <div
        role="status"
        style={{
          padding: 22,
          borderRadius: 20,
          border: "1px solid #a7f3d0",
          background: "linear-gradient(145deg,#ecfdf5 0%,#ffffff 72%)",
          boxShadow: "0 18px 45px rgba(5,150,105,.12)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div
            style={{
              width: 52,
              height: 52,
              flex: "0 0 52px",
              display: "grid",
              placeItems: "center",
              borderRadius: 16,
              background: "#059669",
              color: "#ffffff",
              fontSize: 28,
              fontWeight: 950,
            }}
          >
            ✓
          </div>
          <div>
            <div style={{ ...eyebrowStyle, color: "#047857" }}>İŞLEM TAMAMLANDI</div>
            <h2 style={{ margin: "5px 0 3px", color: "#064e3b" }}>
              Personel hesabı oluşturuldu
            </h2>
            <p style={{ ...sectionTextStyle, margin: 0 }}>
              Hesap aktif edildi ve verilen yetkiler kaydedildi.
            </p>
          </div>
        </div>
      </div>

      <div
        data-personnel-grid
        style={{
          ...infoGridStyle,
          marginTop: 18,
        }}
      >
        <Info label="Ad Soyad" value={account.fullName} />
        <Info label="Görev / Rol" value={ROLE_LABELS[account.role] || account.role} />
        <Info label="Kullanıcı" value={loginValue || "—"} />
        <Info
          label="Şube Erişimi"
          value={account.allBranches ? "Tüm şubeler" : `${account.branchIds.length} şube`}
        />
      </div>

      <div
        data-password-panel
        style={{
          ...passwordPanelStyle,
          marginTop: 18,
          borderColor: "#bfdbfe",
          background: "#eff6ff",
        }}
      >
        <div>
          <h3 style={sectionTitleStyle}>Tek Seferlik Geçici Şifre</h3>
          <p style={sectionTextStyle}>
            Güvenlik nedeniyle bu şifre daha sonra görüntülenemez. Şimdi personele iletin.
          </p>
        </div>

        <div
          style={{
            minWidth: 210,
            padding: "13px 16px",
            borderRadius: 13,
            border: "1px solid #93c5fd",
            background: "#ffffff",
            color: "#0f172a",
            fontSize: 18,
            fontWeight: 950,
            letterSpacing: 1.2,
            textAlign: "center",
            overflowWrap: "anywhere",
          }}
        >
          {account.password}
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <button type="button" onClick={copyLogin} style={secondaryButton}>
            {copied ? "✓ Bilgiler Kopyalandı" : "Giriş Bilgilerini Kopyala"}
          </button>

          <button
            type="button"
            onClick={sendWithWhatsApp}
            disabled={!whatsappNumber}
            style={{
              ...primaryButton,
              background: whatsappNumber ? "#16a34a" : "#94a3b8",
              borderColor: whatsappNumber ? "#15803d" : "#94a3b8",
            }}
          >
            {whatsappOpened
              ? "✓ WhatsApp Açıldı"
              : whatsappNumber
                ? "WhatsApp’tan Bilgileri Gönder"
                : "Telefon Numarası Bulunamadı"}
          </button>
        </div>
      </div>

      <div
        data-personnel-section-header
        style={{ ...sectionHeaderStyle, marginTop: 20, justifyContent: "flex-end" }}
      >
        <button type="button" onClick={onCreateAnother} style={secondaryButton}>
          + Başka Personel Ekle
        </button>
        <button type="button" onClick={onFinish} style={primaryButton}>
          Personel Listesine Dön →
        </button>
      </div>
    </div>
  );
}

function CreateStaffPanel({owner,
  branches,
  permissionDefinitions,
  pending,
  onCancel,
  onSubmit,
}: {owner:boolean;
  branches: Branch[];
  permissionDefinitions: PermissionDefinition[];
  pending: boolean;
  onCancel: () => void;
  onSubmit: (input: CreateStaffInput) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] =
    useState<Exclude<UserRole, "owner">>("coach");
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [allBranches,setAllBranches]=useState(false);
  const available=permissionDefinitions.filter(d=>owner||!/^(accounts|permissions|system|staff)\./.test(d.permission_key));
  const defaults=(r:string)=>(presets[r]||[]).filter(k=>available.some(d=>d.permission_key===k));
  const [permissionKeys,setPermissionKeys]=useState<string[]>(()=>defaults("coach"));
  const [step,move]=useState(0);
  const [query,setQuery]=useState("");
  const titles=["Kişisel bilgiler","Rol ve şube","Yetkiler","Giriş ve güvenlik","Özet ve onay"];
  const matches=available.filter(d=>foldTR([MODULE_LABELS[d.module_key],d.label,d.permission_key].join(" ")).includes(foldTR(query.trim())));
  const err=!fullName.trim()?"Ad soyad girin.":!phone.trim()&&!email.trim()?"Telefon veya e-posta girin.":email.trim()&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())?"E-posta adresini kontrol edin.":phone.trim()&&!/^\+?[\d ()-]+$/.test(phone.trim())||phone.trim()&&!/^\d{10,15}$/.test(phone.replace(/\D/g,""))?"Telefon numarasını kontrol edin.":"";
  const titleRef=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{titleRef.current?.focus({preventScroll:true});titleRef.current?.closest(".personnelDetail")?.scrollIntoView({block:"start"})},[step]);
  const blocked=step===0?err:step===3&&password.trim().length<8?"En az 8 karakter girin.":"";
  return <div data-create-panel className="staffSteps">
    <div className="staffLine"><strong>YENİ PERSONEL · {step+1} / 5</strong><button type="button" data-cancel-draft disabled={pending} style={secondaryButton} onClick={onCancel}>Vazgeç</button></div>
    <div className="staffTrack" aria-hidden="true">{titles.map((t,i)=><span key={t} data-on={i<=step}/>)}</div>
    <h2 ref={titleRef} tabIndex={-1}>{titles[step]}</h2>
    <div className="staffBody" key={step}>
    {step===0&&<><p>Ad soyad ile birlikte telefon veya e-posta girin.</p>
          <div data-personnel-form-grid style={formGridStyle}>
        <Field label="Ad Soyad">
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            style={inputStyle}
          />
        </Field>

        <Field label="Telefon">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel" placeholder="05xx xxx xx xx"
            style={inputStyle}
          />
        </Field>

        <Field label="E-posta">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            type="email"
            style={inputStyle}
          />
        </Field>
    </div></>}
    {step===1&&<>
            <Field label="Görev / Rol">
          <select
            value={role}
            onChange={(e) =>
              {const r=e.target.value as typeof role;setRole(r);setPermissionKeys(defaults(r));setQuery("")}
            }
            style={inputStyle}
          >
            {STAFF_ROLES.filter(([r])=>owner||r!=="admin").map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
    <p>Rolü değiştirdiğinizde özel seçimler yerine yeni rolün önerilen izinleri seçilir.</p>
            <h3 style={sectionTitleStyle}>Şubeler</h3>

        <button aria-pressed={allBranches}
          type="button"
          onClick={() => {
            const next = !allBranches;
            setAllBranches(next);
            setBranchIds(next ? branches.map((b) => b.id) : []);
          }}
          style={{
            ...branchCardStyle,
            borderColor: allBranches ? "#1769e8" : "#dfe7f1",
          }}
        >
          <strong>Tüm Şubeler</strong>
          <Switch active={allBranches} />
        </button>

        <div data-personnel-grid style={branchGridStyle}>
          {branches.map((branch) => {
            const active = allBranches || branchIds.includes(branch.id);

            return (
              <button aria-pressed={active}
                key={branch.id}
                type="button"
                disabled={allBranches}
                onClick={() =>
                  setBranchIds((prev) =>
                    prev.includes(branch.id)
                      ? prev.filter((id) => id !== branch.id)
                      : [...prev, branch.id]
                  )
                }
                style={{
                  ...branchCardStyle,
                  borderColor: active ? "#1769e8" : "#dfe7f1",
                  opacity: allBranches ? 0.7 : 1,
                }}
              >
                <span>{branch.name}</span>
                <Switch active={active} />
              </button>
            );
          })}
        </div>
    </>}
    {step===2&&<>
    <div className="staffLine"><strong>{ROLE_LABELS[role]} · {permissionKeys.length} izin</strong><button type="button" style={secondaryButton} onClick={()=>{setPermissionKeys(defaults(role));setQuery("")}}>Rol izinlerine dön</button></div>
    <p>Yoklama alma ve düzenleme izinleri görüntülemeyi de açar. Görüntülemeyi kaldırırsanız bu iki izin de kaldırılır.</p>
    <input aria-label="Başlangıç yetkisi ara" type="search" value={query} onChange={e=>setQuery(e.target.value)} style={inputStyle} placeholder="Modül veya yetki ara"/>
    {!matches.length&&<p>Eşleşen yetki yok.</p>}
    {Array.from(new Set(matches.map(d=>d.module_key))).map(key=>{
      const list=matches.filter(d=>d.module_key===key);
      return <details className="spModule" key={key} open={!!query.trim()||undefined}>
      <summary>{MODULE_LABELS[key]||key}<span>{list.filter(d=>permissionKeys.includes(d.permission_key)).length} / {list.length}</span></summary>
              <div style={permissionListStyle}>
          {list.map((permission) => {
            const active = permissionKeys.includes(permission.permission_key);

            return (
              <button aria-pressed={active}
                key={permission.permission_key}
                type="button"
                onClick={() =>
                  setPermissionKeys((prev) =>
                    active
                      ? prev.filter(key=>key!==permission.permission_key && !(permission.permission_key==="attendance.view"&&["attendance.take","attendance.edit"].includes(key)))
                      : [...new Set([...prev,permission.permission_key,...(["attendance.take","attendance.edit"].includes(permission.permission_key)?["attendance.view"]:[])])]
                  )
                }
                style={permissionRowStyle}
              >
                <span style={{ textAlign: "left" }}>
                  <strong>{permission.label}</strong>
                  <small style={permissionHelpStyle}>
                    {MODULE_LABELS[permission.module_key] ||
                      permission.module_key}
                  </small>
                </span>
                <Switch active={active} />
              </button>
            );
          })}
        </div>
      </details>})}</>}
    {step===3&&<><p>Bu hesap için geçici bir giriş şifresi belirleyin.</p>        <Field label="Geçici Şifre">
          <PasswordField
            value={password}
            onChange={setPassword}
            disabled={pending}
            placeholder="En az 8 karakter"
          />
        </Field></>}
    {step===4&&<><h3>{fullName}</h3><p>{[phone,email].filter(Boolean).join(" · ")}</p>
    <p><strong>{ROLE_LABELS[role]}</strong> · {allBranches?"Tüm şubeler":branches.filter(b=>branchIds.includes(b.id)).map(b=>b.name).join(", ")||"Şube seçilmedi"}</p>
    <p>Geçici şifre hazır</p><strong>Seçilen izinler ({permissionKeys.length})</strong>
    <ul>{available.filter(d=>permissionKeys.includes(d.permission_key)).map(d=><li key={d.permission_key}>{d.label}</li>)}</ul>
    </>}
    </div>
    {blocked&&<small role="status">{blocked}</small>}
    <div className="staffLine staffFoot">
    <button type="button" disabled={pending||!step} style={secondaryButton} onClick={()=>move(step-1)}>Geri</button>
    {step<4?<button key="next" type="button" style={primaryButton} disabled={!!blocked||pending} onClick={()=>move(step+1)}>Devam</button>:
          <button key="save"
        type="button"
        disabled={
          pending ||
          !fullName.trim() ||
          (!phone.trim() && !email.trim()) ||
          password.trim().length < 8
        }
        onClick={() =>
          onSubmit({
            fullName,
            phone,
            email,
            password,
            role,
            branchIds,
            allBranches,
            permissionKeys,
          })
        }
        style={primaryButton}
      >
        {pending ? "Oluşturuluyor..." : "Kaydet"}
      </button>}
    </div></div>;
}
function QuickToggle({
  title,
  description,
  active,
  pending,
  onClick,
}: {
  title: string;
  description: string;
  active: boolean;
  pending: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      style={quickCardButtonStyle}
    >
      <span style={{ textAlign: "left" }}>
        <strong>{title}</strong>
        <small style={quickDescriptionStyle}>{description}</small>
      </span>
      <Switch active={active} />
    </button>
  );
}

function QuickDual({
  title,
  description,
  pending,
  onOpen,
  onClose,
}: {
  title: string;
  description: string;
  pending: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  return (
    <div style={quickCardStyle}>
      <span>
        <strong>{title}</strong>
        <small style={quickDescriptionStyle}>{description}</small>
      </span>

      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          disabled={pending}
          onClick={onOpen}
          style={openButtonStyle}
        >
          Aç
        </button>

        <button
          type="button"
          disabled={pending}
          onClick={onClose}
          style={closeButtonStyle}
        >
          Kapat
        </button>
      </div>
    </div>
  );
}

function Switch({ active }: { active: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        ...switchTrackStyle,
        background: active ? "#16a34a" : "#cbd5e1",
      }}
    >
      <span
        style={{
          ...switchKnobStyle,
          transform: active ? "translateX(20px)" : "translateX(0)",
        }}
      />
    </span>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div style={infoCardStyle}>
      <span style={infoLabelStyle}>{label}</span>
      <strong style={infoValueStyle}>{value}</strong>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label style={fieldStyle}>
      <span>{label}</span>
      {children}
    </label>
  );
}

const statsGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4,minmax(0,1fr))",
  gap: 12,
  marginBottom: 16,
};

const statCardStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 16,
  padding: 16,
  display: "grid",
  gap: 5,
};

const statTitleStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 11,
  fontWeight: 800,
};

const statValueStyle: React.CSSProperties = {
  color: "#0f172a",
  fontSize: 28,
  lineHeight: 1,
};

const statNoteStyle: React.CSSProperties = {
  color: "#94a3b8",
  fontSize: 10,
};

const workspaceStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "350px minmax(0,1fr)",
  gap: 14,
  alignItems: "start",
};

const sidebarStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 18,
  overflow: "hidden",
};

const sidebarHeaderStyle: React.CSSProperties = {
  padding: 16,
  borderBottom: "1px solid #e8eef6",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
};

const eyebrowStyle: React.CSSProperties = {
  color: "#1769e8",
  fontSize: 10,
  fontWeight: 900,
  letterSpacing: 1,
};

const filtersStyle: React.CSSProperties = {
  padding: 12,
  display: "grid",
  gap: 8,
  borderBottom: "1px solid #eef2f7",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
  borderRadius: 10,
  border: "1px solid #d8e2ee",
  background: "#fff",
  color: "#0f172a",
  outline: "none",
};

const personListStyle: React.CSSProperties = {
  padding: 9,
  display: "grid",
  gap: 8,
  maxHeight: "70vh",
  overflowY: "auto",
};

const personCardStyle: React.CSSProperties = {
  width: "100%",
  display: "flex",
  gap: 10,
  alignItems: "flex-start",
  border: "1px solid #e2e8f0",
  borderRadius: 14,
  padding: 12,
  cursor: "pointer",
  textAlign: "left",
  color: "#0f172a",
};

const avatarStyle: React.CSSProperties = {
  width: 42,
  height: 42,
  borderRadius: 12,
  background: "#eaf3ff",
  color: "#1769e8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 900,
  flexShrink: 0,
};

const personCardTopStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 8,
};

const personNameStyle: React.CSSProperties = {
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const personMetaStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 11,
  marginTop: 2,
};

const personTinyStatsStyle: React.CSSProperties = {
  display: "flex",
  gap: 8,
  flexWrap: "wrap",
  marginTop: 7,
  color: "#64748b",
  fontSize: 9,
};

const activeBadgeStyle: React.CSSProperties = {
  padding: "4px 7px",
  borderRadius: 999,
  background: "#dcfce7",
  color: "#166534",
  fontSize: 9,
  fontWeight: 900,
};

const passiveBadgeStyle: React.CSSProperties = {
  ...activeBadgeStyle,
  background: "#fee2e2",
  color: "#991b1b",
};

const arrowStyle: React.CSSProperties = {
  color: "#1769e8",
  fontSize: 25,
  lineHeight: 1,
  marginTop: 5,
};

const detailPanelStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 18,
  overflow: "hidden",
  minHeight: 650,
};

const personHeaderStyle: React.CSSProperties = {
  padding: 20,
  borderBottom: "1px solid #e8eef6",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 16,
  flexWrap: "wrap",
};

const bigAvatarStyle: React.CSSProperties = {
  width: 58,
  height: 58,
  borderRadius: 16,
  background: "#eaf3ff",
  color: "#1769e8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 20,
  fontWeight: 900,
};

const headerMetaStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 12,
  marginTop: 5,
};

const superBadgeStyle: React.CSSProperties = {
  padding: "7px 10px",
  borderRadius: 999,
  background: "#eef2ff",
  color: "#4338ca",
  fontSize: 11,
  fontWeight: 900,
};

const activeLargeBadgeStyle: React.CSSProperties = {
  padding: "7px 10px",
  borderRadius: 999,
  background: "#dcfce7",
  color: "#166534",
  fontSize: 11,
  fontWeight: 900,
};

const passiveLargeBadgeStyle: React.CSSProperties = {
  ...activeLargeBadgeStyle,
  background: "#fee2e2",
  color: "#991b1b",
};

const tabsStyle: React.CSSProperties = {
  display: "flex",
  gap: 4,
  padding: "10px 14px",
  borderBottom: "1px solid #e8eef6",
  overflowX: "auto",
};

const tabButtonStyle: React.CSSProperties = {
  border: 0,
  background: "transparent",
  color: "#64748b",
  borderRadius: 9,
  padding: "9px 11px",
  fontSize: 11,
  fontWeight: 850,
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const activeTabButtonStyle: React.CSSProperties = {
  background: "#1769e8",
  color: "#fff",
};

const tabContentStyle: React.CSSProperties = {
  padding: 22,
};

const infoGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4,minmax(0,1fr))",
  gap: 10,
};

const infoCardStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 13,
  background: "#fbfdff",
  display: "grid",
  gap: 6,
};

const infoLabelStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 10,
  fontWeight: 800,
};

const infoValueStyle: React.CSSProperties = {
  color: "#0f172a",
  fontSize: 14,
};

const warningStyle: React.CSSProperties = {
  marginTop: 18,
  border: "1px solid #fed7aa",
  background: "#fff7ed",
  color: "#9a3412",
  borderRadius: 12,
  padding: 14,
  fontWeight: 750,
  fontSize: 12,
};

const noticeStyle: React.CSSProperties = {
  marginTop: 16,
  border: "1px solid #bfdbfe",
  background: "#eff6ff",
  color: "#1d4ed8",
  borderRadius: 12,
  padding: 12,
  fontSize: 11,
};

const sectionTitleStyle: React.CSSProperties = {
  margin: 0,
  color: "#0f172a",
  fontSize: 16,
};

const sectionTextStyle: React.CSSProperties = {
  margin: "6px 0 0",
  color: "#64748b",
  fontSize: 11,
  lineHeight: 1.5,
};

const sectionHeaderStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "space-between",
  gap: 12,
  marginBottom: 16,
};

const autoSaveBadgeStyle: React.CSSProperties = {
  padding: "6px 9px",
  borderRadius: 999,
  background: "#ecfdf5",
  color: "#15803d",
  fontSize: 10,
  fontWeight: 900,
};

const formGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2,minmax(0,1fr))",
  gap: 10,
  marginTop: 12,
};

const fieldStyle: React.CSSProperties = {
  display: "grid",
  gap: 6,
  color: "#64748b",
  fontSize: 10,
  fontWeight: 900,
};

const primaryButton: React.CSSProperties = {
  border: 0,
  borderRadius: 10,
  background: "#1769e8",
  color: "#fff",
  padding: "11px 15px",
  fontSize: 11,
  fontWeight: 900,
  cursor: "pointer",
  marginTop: 14,
};

const smallPrimaryButton: React.CSSProperties = {
  ...primaryButton,
  marginTop: 0,
  padding: "9px 11px",
};

const secondaryButton: React.CSSProperties = {
  border: "1px solid #d8e2ee",
  borderRadius: 10,
  background: "#fff",
  color: "#334155",
  padding: "9px 12px",
  fontWeight: 850,
  cursor: "pointer",
};

const branchGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2,minmax(0,1fr))",
  gap: 8,
  marginTop: 10,
};

const branchCardStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid #dfe7f1",
  background: "#fff",
  borderRadius: 12,
  padding: 13,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  color: "#0f172a",
  cursor: "pointer",
  textAlign: "left",
};

const branchHelpStyle: React.CSSProperties = {
  display: "block",
  color: "#64748b",
  fontSize: 10,
  marginTop: 3,
};

const switchTrackStyle: React.CSSProperties = {
  width: 42,
  height: 22,
  borderRadius: 999,
  padding: 2,
  display: "inline-flex",
  alignItems: "center",
  transition: "all .18s ease",
  flexShrink: 0,
};

const switchKnobStyle: React.CSSProperties = {
  width: 18,
  height: 18,
  borderRadius: "50%",
  background: "#fff",
  boxShadow: "0 1px 4px rgba(15,23,42,.25)",
  transition: "transform .18s ease",
};

const quickGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(3,minmax(0,1fr))",
  gap: 10,
  marginBottom: 20,
};

const quickCardStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 13,
  padding: 14,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
};

const quickCardButtonStyle: React.CSSProperties = {
  ...quickCardStyle,
  width: "100%",
  background: "#fff",
  color: "#0f172a",
  cursor: "pointer",
  textAlign: "left",
};

const quickDescriptionStyle: React.CSSProperties = {
  display: "block",
  color: "#64748b",
  fontSize: 10,
  marginTop: 4,
  lineHeight: 1.4,
};

const openButtonStyle: React.CSSProperties = {
  border: 0,
  borderRadius: 8,
  background: "#dcfce7",
  color: "#166534",
  padding: "8px 10px",
  fontWeight: 900,
  cursor: "pointer",
};

const closeButtonStyle: React.CSSProperties = {
  border: 0,
  borderRadius: 8,
  background: "#fee2e2",
  color: "#991b1b",
  padding: "8px 10px",
  fontWeight: 900,
  cursor: "pointer",
};

const permissionSectionStyle: React.CSSProperties = {
  marginBottom: 18,
};

const moduleTitleStyle: React.CSSProperties = {
  color: "#475569",
  fontSize: 11,
  fontWeight: 900,
  marginBottom: 7,
};

const permissionListStyle: React.CSSProperties = {
  display: "grid",
  gap: 6,
};

const permissionRowStyle: React.CSSProperties = {
  width: "100%",
  border: "1px solid #e2e8f0",
  borderRadius: 11,
  padding: "11px 12px",
  background: "#fff",
  color: "#0f172a",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
  cursor: "pointer",
};

const permissionHelpStyle: React.CSSProperties = {
  display: "block",
  color: "#64748b",
  fontSize: 10,
  marginTop: 3,
};

const permissionStateStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
};

const securityGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(2,minmax(0,1fr))",
  gap: 10,
  marginBottom: 14,
};

const securityCardStyle: React.CSSProperties = {
  border: "1px solid #e2e8f0",
  borderRadius: 13,
  padding: 15,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
};

const securityLabelStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 10,
  fontWeight: 850,
};

const securityValueStyle: React.CSSProperties = {
  display: "block",
  fontSize: 18,
  marginTop: 4,
};

const securityTextStyle: React.CSSProperties = {
  margin: "6px 0 0",
  color: "#64748b",
  fontSize: 10,
  lineHeight: 1.4,
};

const cleanButtonStyle: React.CSSProperties = {
  border: 0,
  background: "transparent",
  cursor: "pointer",
  padding: 0,
};

const passwordPanelStyle: React.CSSProperties = {
  marginTop: 18,
  paddingTop: 18,
  borderTop: "1px solid #edf1f6",
  display: "flex",
  alignItems: "center",
  gap: 12,
  flexWrap: "wrap",
};

const timelineStyle: React.CSSProperties = {
  display: "grid",
  gap: 8,
};

const timelineItemStyle: React.CSSProperties = {
  display: "flex",
  gap: 10,
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 13,
};

const timelineDotStyle: React.CSSProperties = {
  width: 10,
  height: 10,
  borderRadius: "50%",
  background: "#1769e8",
  marginTop: 4,
  flexShrink: 0,
};

const timelineTopStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 10,
  fontSize: 11,
};

const timelineTimeStyle: React.CSSProperties = {
  color: "#64748b",
  fontSize: 10,
};

const timelineDescriptionStyle: React.CSSProperties = {
  color: "#475569",
  fontSize: 11,
  marginTop: 5,
};

const timelineMetaStyle: React.CSSProperties = {
  color: "#94a3b8",
  fontSize: 9,
  marginTop: 5,
};

const createSectionStyle: React.CSSProperties = {
  marginTop: 20,
  paddingTop: 18,
  borderTop: "1px solid #edf1f6",
};

const pendingBarStyle: React.CSSProperties = {
  position: "fixed",
  top: 76,
  left: "50%",
  transform: "translateX(-50%)",
  zIndex: 999,
  borderRadius: 999,
  padding: "8px 13px",
  background: "#0f172a",
  color: "#fff",
  fontSize: 11,
  fontWeight: 850,
  boxShadow: "0 8px 30px rgba(15,23,42,.22)",
  display: "flex",
  alignItems: "center",
  gap: 8,
};

const spinnerStyle: React.CSSProperties = {
  width: 12,
  height: 12,
  border: "2px solid rgba(255,255,255,.35)",
  borderTopColor: "#fff",
  borderRadius: "50%",
  display: "inline-block",
};

const emptyPanelStyle: React.CSSProperties = {
  minHeight: 300,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexDirection: "column",
  gap: 12,
  color: "#64748b",
};
