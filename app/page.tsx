import Arrival,{TeamHub} from "./personel-puantaj/arrival";
import VoiceDesk from "./yapay-zeka/voice-desk";
import { formatDisplayDate } from "@/lib/dates/display";
import Link from "next/link";
import { countStartedStudents } from "@/lib/students/start-status";
import { redirect } from "next/navigation";

import {
  requireProfile,
  type UserRole,
} from "@/lib/auth/profile";

import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";

import { Icons } from "@/app/components/dashboard-icons";
import GlobalSearch from "@/app/components/global-search";
import SidebarToggle from "@/app/components/sidebar-toggle";

import "./dashboard.css";
import "./dashboard-polish.css";

export const dynamic = "force-dynamic";

type MenuItem = {
  label: string;
  href: string;
  roles: UserRole[];
  icon: keyof typeof Icons;
  group: string;
  moduleKey: string;
};

type StatItem = {
  label: string;
  value: number | string | null;
  note: string;
  icon: keyof typeof Icons;
  tone: string;
  href: string;
  moduleKey: string;
};

type QuickItem = {
  label: string;
  href: string;
  icon: keyof typeof Icons;
  roles: UserRole[];
  moduleKey: string;
  badge?: number | null;
};

const allRoles: UserRole[] = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
  "accounting",
  "coach",
  "guardian",
];

const management: UserRole[] = [
  "owner",
  "admin",
  "branch_manager",
];

const staff: UserRole[] = [
  "owner",
  "admin",
  "branch_manager",
  "registration_staff",
  "accounting",
  "coach",
];

const menu: MenuItem[] = [
  { label: "Yapay Zekâ Asistanı", href: "/yapay-zeka", roles: allRoles, icon: "assistant", group: "GENEL", moduleKey: "dashboard" },
  {
    label: "Ana Sayfa",
    href: "/",
    roles: allRoles,
    icon: "dashboard",
    group: "GENEL",
    moduleKey: "dashboard",
  },
  {
    label: "Ön Kayıtlar",
    href: "/on-kayitlar",
    roles: ["owner", "admin", "branch_manager", "registration_staff"],
    icon: "note",
    group: "GENEL",
    moduleKey: "preregistration",
  },
  {
    label: "Öğrenciler",
    href: "/ogrenciler",
    roles: staff,
    icon: "child",
    group: "GENEL",
    moduleKey: "students",
  },
  {
    label: "Veliler",
    href: "/veliler",
    roles: ["owner", "admin", "branch_manager", "registration_staff"],
    icon: "users",
    group: "GENEL",
    moduleKey: "students",
  },
  {
    label: "Şubeler",
    href: "/subeler",
    roles: management,
    icon: "branch",
    group: "EĞİTİM",
    moduleKey: "branches",
  },
  {
    label: "Gruplar",
    href: "/gruplar",
    roles: staff,
    icon: "group",
    group: "EĞİTİM",
    moduleKey: "groups",
  },
  {
    label: "Ders Programı",
    href: "/ders-programi",
    roles: allRoles,
    icon: "calendar",
    group: "EĞİTİM",
    moduleKey: "schedule",
  },
  {
    label: "Operasyon Planı",
    href: "/operasyon-plani",
    roles: allRoles,
    icon: "calendar",
    group: "EĞİTİM",
    moduleKey: "operations",
  },
  {
    label: "Yoklama",
    href: "/yoklama",
    roles: ["owner", "admin", "branch_manager", "coach"],
    icon: "check",
    group: "EĞİTİM",
    moduleKey: "attendance",
  },
  {
    label: "Paketler",
    href: "/paketler",
    roles: [
      "owner",
      "admin",
      "branch_manager",
      "registration_staff",
      "accounting",
      "guardian",
    ],
    icon: "approval",
    group: "FİNANS",
    moduleKey: "finance",
  },
  {
    label: "Günlük Kasa",
    href: "/kasa",
    roles: ["owner", "admin", "branch_manager", "accounting"],
    icon: "wallet",
    group: "FİNANS",
    moduleKey: "finance",
  },
  {
    label: "Fatura Merkezi",
    href: "/fatura-merkezi",
    roles: ["owner", "admin", "accounting"],
    icon: "approval",
    group: "FİNANS",
    moduleKey: "finance",
  },
  {
    label: "Ödemeler",
    href: "/odemeler",
    roles: ["owner", "admin", "branch_manager", "accounting", "guardian"],
    icon: "wallet",
    group: "FİNANS",
    moduleKey: "finance",
  },
  {
    label: "Antrenörler", href: "/personel-puantaj", roles: staff,
    icon: "users", group: "EKİP", moduleKey: "attendance",
  },
  {
    label: "Hazır Mesajlar",
    href: "/hazir-mesajlar",
    roles: staff,
    icon: "message",
    group: "İLETİŞİM",
    moduleKey: "dashboard",
  },
  {
  label: "Bildirimler",
  href: "/bildirimler",
  roles: staff,
  icon: "bell",
  group: "İLETİŞİM",
  moduleKey: "dashboard",
},
{
  label: "Uyarılar",
  href: "/uyarilar",
  roles: staff,
  icon: "bell",
  group: "YÖNETİM",
  moduleKey: "dashboard",
},
  {
    label: "Onay Merkezi",
    href: "/onay-merkezi",
    roles: management,
    icon: "approval",
    group: "YÖNETİM",
    moduleKey: "permissions",
  },
  {
    label: "Kullanıcılar ve Yetkiler",
    href: "/kullanicilar-ve-yetkiler",
    roles: ["owner", "admin"],
    icon: "users",
    group: "YÖNETİM",
    moduleKey: "permissions",
  },
  {
    label: "Raporlar",
    href: "/raporlar",
    roles: management,
    icon: "chart",
    group: "YÖNETİM",
    moduleKey: "reports",
  },
  {
    label: "Ayarlar",
    href: "/ayarlar",
    roles: ["owner", "admin"],
    icon: "settings",
    group: "YÖNETİM",
    moduleKey: "permissions",
  },
];

const roleLabels: Record<UserRole, string> = {
  pending: "Onay Bekliyor",
  owner: "Kurucu Yönetici",
  admin: "Yönetici",
  branch_manager: "Şube Yöneticisi",
  registration_staff: "Kayıt Personeli",
  accounting: "Muhasebe",
  coach: "Eğitmen",
  guardian: "Veli",
};


async function getAllowedModules(profileId: string, role: UserRole) {
  if (role === "owner") {
    return {
      fullAccess: true,
      allowedModules: ["*"],
    };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    console.error("SprintOS ana sayfa yetki kontrolü için ortam değişkenleri eksik.");
    return {
      fullAccess: false,
      allowedModules: [] as string[],
    };
  }

  const admin = createAdminClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data: staffRow, error: staffError } = await admin
    .from("staff")
    .select("id, is_active, login_enabled, is_super_user")
    .eq("auth_user_id", profileId)
    .maybeSingle();

  if (
    staffError ||
    !staffRow ||
    !staffRow.is_active ||
    !staffRow.login_enabled
  ) {
    return {
      fullAccess: false,
      allowedModules: [] as string[],
    };
  }

  if (staffRow.is_super_user) {
    return {
      fullAccess: true,
      allowedModules: ["*"],
    };
  }

  const { data: permissionRows, error: permissionError } = await admin
    .from("staff_permissions")
    .select("permission_key")
    .eq("staff_id", staffRow.id)
    .eq("is_allowed", true);

  if (permissionError || !permissionRows?.length) {
    return {
      fullAccess: false,
      allowedModules: [] as string[],
    };
  }

  const permissionKeys = permissionRows.map((row) =>
    String(row.permission_key)
  );

  const { data: definitions, error: definitionsError } = await admin
    .from("permission_definitions")
    .select("module_key")
    .in("permission_key", permissionKeys)
    .eq("is_active", true);

  if (definitionsError) {
    return {
      fullAccess: false,
      allowedModules: [] as string[],
    };
  }

  return {
    fullAccess: false,
    allowedModules: Array.from(
      new Set(
        (definitions ?? [])
          .map((row) => String(row.module_key || ""))
          .filter(Boolean)
      )
    ),
  };
}

async function safeCount(
  table: string,
  organizationId: string | null,
  filters?: Array<[string, string]>
) {
  try {
    if (!organizationId) return null;
    const supabase = await createClient();

    let query = supabase
      .from(table)
      .select("id", {
        count: "exact",
        head: true,
      }).eq("organization_id", organizationId);

    if (table === "students") query = query.eq("is_deleted", false);

    for (const [key, value] of filters || []) {
      query = query.eq(key, value);
    }

    const {
      count,
      error,
    } = await query;

    if (error) {
      console.error(
        `${table} sayaç hatası:`,
        error
      );

      return null;
    }

    return count;
  } catch (error) {
    console.error(
      `${table} sayaç işlemi başarısız:`,
      error
    );

    return null;
  }
}

async function activeBranches(organizationId: string | null) {
  if (!organizationId) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("branches").select("id,name")
      .eq("organization_id", organizationId).eq("is_active", true).order("name");
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

async function startedStudentCount(organizationId: string | null) {
  if (!organizationId) return null;
  try {
    const supabase = await createClient();
    const [students, enrollments, plans] = await Promise.all([
      supabase.from("students").select("id,status").eq("organization_id", organizationId).eq("status", "active").eq("is_deleted", false),
      supabase.from("student_enrollments").select("student_id,start_date,start_confirmation_required,actual_started_at")
        .eq("organization_id", organizationId).eq("status", "active").order("created_at", {ascending: false}),
      supabase.from("student_attendance_plans").select("student_id,start_date")
        .eq("organization_id", organizationId).eq("is_active", true).order("created_at", {ascending: false}),
    ]);
    if (students.error || enrollments.error || plans.error) return null;
    const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date());
    return countStartedStudents(students.data ?? [], enrollments.data ?? [], plans.data ?? [], today);
  } catch {
    return null;
  }
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ yonetim?: string }> }) {
  const profile = await requireProfile();

  /*
   * VELİ ANA YÖNETİM EKRANINI GÖRMEZ.
   */
  if (profile.role === "guardian") {
    redirect("/veli-paneli");
  }

  if (profile.base_role === "coach" && (!profile.is_super_user || (await searchParams).yonetim !== "1")) {
    const { default: CoachHome } = await import("@/app/personel-puantaj/coach-home");
    return <CoachHome profile={profile} />;
  }

  const clock = new Date();
  const zone = "Europe/Istanbul";
  const hour = Number(new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",hourCycle:"h23"}).format(clock));
  const greeting = hour < 5 || hour >= 22 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  const first = profile.full_name?.trim().split(/\s+/)[0];
  const ownerAlias = profile.role === "owner" && (!first || first.toLowerCase() === "sprintyuzmeokulu");
  const welcomeName = ownerAlias || first?.toLocaleLowerCase("tr-TR")==="bulut" ? "Bulut Hoca" : first;
  const access = await getAllowedModules(profile.id, profile.role);

  const canAccessModule = (moduleKey: string) =>
    access.fullAccess ||
    access.allowedModules.includes("*") ||
    access.allowedModules.includes(moduleKey);

  const visibleMenu = menu.filter(
    (item) =>
      item.roles.includes(profile.role) &&
      (item.href === "/yapay-zeka" || canAccessModule(item.moduleKey))
  );

  const isCoach =
    profile.role === "coach";

  const isManager =
    management.includes(profile.role);

  const [
    activeStudents,
    preRegistrations,
    openAlerts,
    pendingApprovals,
    pendingCash,
    branches,
  ] = await Promise.all([
    startedStudentCount(profile.organization_id),

    safeCount(
      "students",
      profile.organization_id,
      [["status", "pre_registration"]]
    ),

    safeCount(
      "alerts",
      profile.organization_id,
      [["status", "open"]]
    ),

    safeCount(
      "approval_requests",
      profile.organization_id,
      [["status", "pending"]]
    ),

    safeCount(
      "student_payments",
      profile.organization_id,
      [["cash_handover_status", "handoff_pending"]]
    ),
    canAccessModule("branches") ? activeBranches(profile.organization_id) : Promise.resolve(null),
  ]);

  const today =
    formatDisplayDate(new Date());


  /*
   * =========================================================
   * ANA SAYFA İSTATİSTİKLERİ
   * =========================================================
   */

  const managerStats: StatItem[] = [
    {
      label: "Aktif Öğrenci",
      value: activeStudents,
      note: "Tüm şubeler",
      icon: "child",
      tone: "blue",
      href: "/ogrenciler?durum=active",
      moduleKey: "students",
    },
    {
      label: "Bekleyen Ön Kayıt",
      value: preRegistrations,
      note: "Geri dönüş bekliyor",
      icon: "note",
      tone: "orange",
      href: "/on-kayitlar?durum=bekleyen",
      moduleKey: "preregistration",
    },
    {
      label: "Bekleyen Uyarı",
      value: openAlerts,
      note: "İşlem gerektiriyor",
      icon: "bell",
      tone: "red",
      href: "/uyarilar?durum=open",
      moduleKey: "dashboard",
    },
    {
      label: "Teslim Onayı Bekleyen",
      value: pendingCash,
      note: "Teslim onayı bekliyor",
      icon: "wallet",
      tone: "purple",
      href: "/kasa?durum=handoff_pending",
      moduleKey: "finance",
    },
  ];

  const coachStats: StatItem[] = [
    {
      label: "Bugünkü Dersim",
      value: null,
      note: "Ders programını açın",
      icon: "calendar",
      tone: "blue",
      href: "/ders-programi",
      moduleKey: "schedule",
    },
    {
      label: "Bu Ay Girdiğim Ders",
      value: null,
      note: "Yoklama kayıtlarını açın",
      icon: "check",
      tone: "green",
      href: "/yoklama",
      moduleKey: "attendance",
    },
    {
      label: "Yoklama Bekleyen",
      value: null,
      note: "Yoklamayı kontrol edin",
      icon: "clock",
      tone: "orange",
      href: "/yoklama",
      moduleKey: "attendance",
    },
    {
      label: "Açık Görev",
      value: openAlerts,
      note: "İşlem gerektiriyor",
      icon: "bell",
      tone: "purple",
      href: "/uyarilar",
      moduleKey: "dashboard",
    },
  ];

  const stats = (isCoach ? coachStats : managerStats).filter((item) =>
    canAccessModule(item.moduleKey)
  );

  /*
   * =========================================================
   * HIZLI ERİŞİM
   * =========================================================
   */

  const quickItems: QuickItem[] = [
    {
      label: "Yeni Ön Kayıt",
      href: "/on-kayit",
      icon: "note",
      roles: ["owner", "admin", "branch_manager", "registration_staff"],
      moduleKey: "preregistration",
    },
    {
      label: "Ön Kayıtlar",
      href: "/on-kayitlar",
      icon: "note",
      roles: ["owner", "admin", "branch_manager", "registration_staff"],
      moduleKey: "preregistration",
      badge: preRegistrations,
    },
    {
      label: "Öğrenciler",
      href: "/ogrenciler",
      icon: "child",
      roles: staff,
      moduleKey: "students",
    },
    {
      label: "Veliler",
      href: "/veliler",
      icon: "users",
      roles: ["owner", "admin", "branch_manager", "registration_staff"],
      moduleKey: "students",
    },
    {
      label: "Şubeler",
      href: "/subeler",
      icon: "branch",
      roles: management,
      moduleKey: "branches",
    },
    {
      label: "Gruplar",
      href: "/gruplar",
      icon: "group",
      roles: staff,
      moduleKey: "groups",
    },
    {
      label: "Ders Programı",
      href: "/ders-programi",
      icon: "calendar",
      roles: staff,
      moduleKey: "schedule",
    },
    {
      label: "Yoklama",
      href: "/yoklama",
      icon: "check",
      roles: ["owner", "admin", "branch_manager", "coach"],
      moduleKey: "attendance",
    },
    {
      label: "Ödemeler",
      href: "/odemeler",
      icon: "wallet",
      roles: ["owner", "admin", "branch_manager", "accounting"],
      moduleKey: "finance",
    },
    {
      label: "Günlük Kasa",
      href: "/kasa",
      icon: "wallet",
      roles: ["owner", "admin", "branch_manager", "accounting"],
      moduleKey: "finance",
      badge: pendingCash,
    },
    {
      label: "Onay Merkezi",
      href: "/onay-merkezi",
      icon: "approval",
      roles: management,
      moduleKey: "permissions",
      badge: pendingApprovals,
    },
    {
      label: "Hazır Mesajlar",
      href: "/hazir-mesajlar",
      icon: "message",
      roles: staff,
      moduleKey: "dashboard",
    },
    {
      label: "Uyarılar",
      href: "/uyarilar",
      icon: "bell",
      roles: staff,
      moduleKey: "dashboard",
      badge: openAlerts,
    },
    {
      label: "Kullanıcılar ve Yetkiler",
      href: "/kullanicilar-ve-yetkiler",
      icon: "users",
      roles: ["owner", "admin"],
      moduleKey: "permissions",
    },
    {
      label: "Raporlar",
      href: "/raporlar",
      icon: "chart",
      roles: management,
      moduleKey: "reports",
    },
    {
      label: "Ayarlar",
      href: "/ayarlar",
      icon: "settings",
      roles: ["owner", "admin"],
      moduleKey: "permissions",
    },
  ];
  const visibleQuickItems =
    quickItems.filter(
      (item) =>
        item.roles.includes(profile.role) &&
        canAccessModule(item.moduleKey)
    );

  const favoriteRoutes = [
    { href: "/ogrenciler", tone: "blue" },
    { href: "/on-kayitlar", tone: "amber" },
    { href: "/odemeler", tone: "green" },
    { href: "/yoklama", tone: "purple" },
    { href: "/gruplar", tone: "navy" },
    { href: "/hazir-mesajlar", tone: "teal" },
  ];
  const favorites = favoriteRoutes.flatMap(({ href, tone }) =>
    visibleQuickItems.filter(item => item.href === href).map(item => ({ ...item, tone })),
  );
  const canCreatePreRegistration = visibleQuickItems.some(item => item.href === "/on-kayit");

  const groups = [
    ...new Set(
      visibleMenu.map(
        (item) => item.group
      )
    ),
  ];

  return (
    <main className="proShell">
      {/* =====================================================
          SOL MENÜ
      ===================================================== */}

      <aside className="proSidebar">
        <Link
          href="/"
          className="proBrand"
          title="Ana Sayfaya Dön"
        >
          <div className="proLogo">
            <img
              src="/sprint-logo.png?v=6"
              alt="Sprint Yüzme Okulu"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                borderRadius: "12px",
              }}
            />
          </div>

          <div>
            <strong>
              SPRİNT YÜZME OKULU
            </strong>

            <span>
              SprintOS Yönetim Paneli
            </span>
          </div>
        </Link>

        <nav className="proNav">
          {groups.map(
            (group) => (
              <div
                className="navGroup"
                key={group}
              >
                <p>
                  {group}
                </p>

                {visibleMenu
                  .filter(
                    (item) =>
                      item.group ===
                      group
                  )
                  .map(
                    (item) => {
                      const Icon =
                        Icons[
                          item.icon
                        ];

                      return (
                        <Link
                          key={
                            item.href
                          }
                          href={
                            item.href
                          }
                          className={
                            item.href ===
                            "/"
                              ? "proNavItem active"
                              : "proNavItem"
                          }
                        >
                          <Icon />

                          <span>
                            {
                              item.label
                            }
                          </span>

                          {item.href ===
                            "/uyarilar" &&
                          (openAlerts ?? 0) >
                            0 ? (
                            <b>
                              {
                                openAlerts
                              }
                            </b>
                          ) : null}

                          {item.href ===
                            "/onay-merkezi" &&
                          (pendingApprovals ?? 0) >
                            0 ? (
                            <b>
                              {
                                pendingApprovals
                              }
                            </b>
                          ) : null}
                        </Link>
                      );
                    }
                  )}
              </div>
            )
          )}
        </nav>

        <a href="/auth/signout" className="homeMenuSignout">
          <Icons.logout /> Güvenli Çıkış
        </a>

        <div className="proUser">
          <div className="avatar">
            {(
              profile.full_name ||
              profile.email ||
              "S"
            )
              .charAt(0)
              .toUpperCase()}
          </div>

          <div>
            <strong>
              {profile.full_name ||
                profile.email ||
                "Kullanıcı"}
            </strong>

            <span>
              {
                roleLabels[
                  profile.role
                ]
              }
            </span>
          </div>

          <a
            href="/auth/signout"
            title="Güvenli Çıkış"
            aria-label="Güvenli Çıkış"
          >
            <Icons.logout />
          </a>
        </div>
      </aside>

      {/* =====================================================
          ANA İÇERİK
      ===================================================== */}

      <section className="proMain">
        {/* ===================================================
            ÜST BAR
        =================================================== */}

        <header className="proTopbar sprintHomeTopbar">
          <SidebarToggle />
          <div id="osMark" className="sprintHomeBrand"><div>
            <img className="sprintHomeTopbarLogo" src="/sprint-logo.png?v=6" width={64} height={64} alt="Sprint Yüzme Okulu" />
            </div><span aria-hidden="true">SPRINT<small>YÜZME OKULU</small></span>
          </div>
          <div id="osSearch" className="sprintHomeSearch"><GlobalSearch />{profile.base_role!=="accounting"&&<Link href="/ekip" aria-label="Ekip mesajları" style={{display:"grid",placeItems:"center",width:42,height:44,flexShrink:0,color:"#0756b9",background:"#edf5ff",borderRadius:14}}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 4h16v13H10l-6 4zM8 9h8m-8 4h5"/></svg></Link>}<VoiceDesk home manage={["owner","admin","branch_manager"].includes(profile.role)} reports={["owner","admin"].includes(profile.role)} /></div>
          <div className="sprintHomeTopActions">
            <Link href="/bildirimler" aria-label="Bildirimler" title="Bildirimleri Aç">
              <Icons.bell />
              <span id="sprint-home-notification-badge" />
            </Link>
            <span className="dateText">{today}</span>
          </div>
        </header>

        <div className="dashboardContent">
          
          <style>{`#osSearch{display:flex;align-items:center;gap:9px;min-width:0}
#osSearch>div:first-child{flex:1;min-width:0}
#osSearch>div:last-child{margin:0!important;flex:0 0 46px}
#osSearch>div:last-child>button{height:46px!important;width:46px!important;padding:0!important;justify-content:center;border-radius:14px!important;background:#0756b9!important}
#osSearch>div:last-child>button span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
#osSearch>div:last-child>button svg{width:40px;height:40px}
#osSearch circle{fill:none}
#osSearch .searchBox{background:#edf5ff!important;border-radius:14px!important;min-height:46px!important}
#osMark{display:flex!important;align-items:center;justify-content:center;gap:4px}
#osMark img{display:block!important;width:clamp(52px,17vw,78px)!important;height:auto!important;max-height:none!important;margin-top:-5%;padding:0}
#osMark>div{height:clamp(32px,10vw,47px);overflow:hidden}
#osMark span{display:block!important;color:#072350;font:bold italic clamp(20px,6vw,29px)/1 Arial!important;letter-spacing:.03em}
#osMark small{display:block;font:700 clamp(8px,2.4vw,11px)/1.45 Arial;letter-spacing:.1em}
#osDaily{grid-column:1/-1;min-width:0;margin-bottom:12px}
#osDaily .welcomePool{border-radius:22px;padding:22px;color:white;background:linear-gradient(90deg,#052554 0%,#052554ed 42%,#05255422 100%),url(/indoor-pool.svg) center/cover}
#osDaily h1{font-size:clamp(22px,5vw,29px);color:white;line-height:1.2;margin:16px 0;overflow-wrap:anywhere}
#osDaily time{font-size:14px;color:#d2ebff}
#osDaily .welcomePool a{display:inline-flex;align-items:center;min-height:44px;background:white;color:#102954;font-size:14px;padding:0 17px;text-decoration:none;font-weight:700;border-radius:24px}
#osDaily summary{cursor:pointer;color:#164775;padding:12px 5px;font-weight:600}
#osDaily .osRows{display:grid;gap:6px}
#osDaily .osRows a{display:grid;grid-template-columns:22px 1fr auto 14px;align-items:center;gap:8px;background:#103962;padding:12px;border-radius:12px;color:white;text-decoration:none}
#osDaily .osRows svg{width:20px;height:20px}
`}</style>
          <section id="osDaily" aria-label="Günlük özet">
            <div className="welcomePool">
              <time>{new Intl.DateTimeFormat("tr-TR",{timeZone:zone,day:"numeric",month:"long",year:"numeric",weekday:"long"}).format(clock)}</time>
              <h1>{greeting}{welcomeName && <>,<br/>{welcomeName}</>}</h1>
              {canAccessModule("schedule") && <Link href="/ders-programi">Bugünün dersleri　›</Link>}
            </div>
            {["owner","admin"].includes(profile.base_role)?<TeamHub/>:profile.base_role!=="accounting"?<Arrival/>:null}
            <details><summary>Günlük özeti göster</summary><div id="sprint-home-today" /></details>
          </section>
          <div id="sprint-home-notifications" />
          {(favorites.length > 0 || canCreatePreRegistration) && (
            <section className="sprintHomeQuick" aria-labelledby="sprint-home-quick-heading">
              <div className="sprintHomeQuickHead">
                <h2 id="sprint-home-quick-heading">Hızlı İşlemler</h2>
                {canCreatePreRegistration ? (
                  <Link className="sprintHomeQuickPrimary" href="/on-kayit">
                    <span aria-hidden="true">+</span> Yeni Ön Kayıt
                  </Link>
                ) : isCoach && canAccessModule("attendance") ? (
                  <Link className="sprintHomeQuickPrimary" href="/yoklama">
                    <Icons.check /> Derse Geldim
                  </Link>
                ) : null}
              </div>
              <div className="sprintHomeQuickGrid">
                {favorites.map(({ href, label, icon, tone }) => {
                  const Icon = Icons[icon];
                  return (
                    <Link key={href} href={href} className={`sprintHomeShortcut ${tone}`}>
                      <span className="sprintHomeShortcutIcon" aria-hidden="true"><Icon /></span>
                      <span>{label}</span>
                      <span className="sprintHomeShortcutChevron" aria-hidden="true">›</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* =================================================
              İSTATİSTİK KARTLARI
          ================================================= */}

          <section className="proStats">
            {stats.map(
              (stat) => {
                const Icon =
                  Icons[
                    stat.icon
                  ];

                return (
                  <Link
                    href={
                      stat.href
                    }
                    className={`proStat ${stat.tone}`}
                    key={
                      stat.label
                    }
                    title={stat.value === null ? "Bu bilgi alınamadı. İlgili modülden kontrol edin." : undefined}
                    style={{
                      textDecoration:
                        "none",
                      color:
                        "inherit",
                    }}
                  >
                    <div className="statIcon">
                      <Icon />
                    </div>

                    <div>
                      <span>
                        {
                          stat.label
                        }
                      </span>

                      <strong>
                        {
                          stat.value ?? "—"
                        }
                      </strong>

                      <small>
                        {
                          stat.value === null ? "Bilgi alınamadı · Kontrol edin" : stat.note
                        }
                      </small>
                    </div>
                  </Link>
                );
              }
            )}
          </section>

          {/* =================================================
              ANA SAYFA GRID
          ================================================= */}

          {profile.role === "owner" && <Link href="/sistem-sagligi" style={{display:"block",padding:"12px 16px",background:"#e7f5fc",color:"#093f67",fontWeight:700,borderRadius:14}}>Sistem sağlığı ve günlük kontroller →</Link>}
          <div id="sprint-live-operations-host" data-compensation={["owner", "admin", "branch_manager"].includes(profile.role)} />

          <section className="dashboardGrid">
            {/* BUGÜNKÜ DERSLER */}

            {canAccessModule("schedule") ? (
            <article className="dashCard scheduleCard">
              <div className="dashCardHeader">
                <div>
                  <p>
                    GÜNLÜK OPERASYON
                  </p>

                  <h2>
                    {isCoach
                      ? "Bugünkü Programım"
                      : "Bugünkü Dersler ve Yoklamalar"}
                  </h2>
                </div>

                <Link href="/ders-programi">
                  Takvimi Aç{" "}
                  <Icons.arrow />
                </Link>
              </div>

              <div className="emptyPro">
                <div className="emptyIcon">
                  <Icons.calendar />
                </div>

                <strong>
                  Bugünkü program hazırlanıyor
                </strong>

                <span>
                  Bir sonraki adımda
                  bugünün tüm
                  derslerini saat,
                  şube, grup,
                  eğitmen, öğrenci
                  sayısı ve yoklama
                  durumuyla burada
                  canlı göstereceğiz.
                </span>

                <Link href="/ders-programi">
                  Ders programına git
                </Link>
              </div>
            </article>
            ) : null}

            {/* UYARILAR */}

            <article className="dashCard alertCard">
              <div className="dashCardHeader">
                <div>
                  <h2>
                    Akıllı Uyarılar
                  </h2>
                </div>

                <Link href="/uyarilar">
                  Tümünü Gör{" "}
                  <Icons.arrow />
                </Link>
              </div>

              <div className="alertList">
                {(openAlerts ?? 0) > 0 ? (
                  <div className="alertItem urgent">
                    <span>
                      <Icons.bell />
                    </span>

                    <div>
                      <strong>
                        {openAlerts}{" "}
                        açık uyarı
                        bulunuyor
                      </strong>
                    </div>

                    <Link href="/uyarilar">
                      İncele
                    </Link>
                  </div>
                ) : (
                  <div className={`alertItem ${openAlerts === null ? "warning" : "success"}`}>
                    <span>
                      <Icons.check />
                    </span>

                    <div>
                      <strong>
                        {openAlerts === null ? "Uyarılar kontrol edilemedi" : "Açık uyarı yok"}
                      </strong>

                      <small>
                        {openAlerts === null ? "Uyarılar sayfasından kontrol edin." : "Şu anda açık uyarı bulunmuyor."}
                      </small>
                    </div>
                  </div>
                )}

                {isManager &&
                canAccessModule("permissions") &&
                (pendingApprovals ?? 0) >
                  0 ? (
                  <div className="alertItem warning">
                    <span>
                      <Icons.approval />
                    </span>

                    <div>
                      <strong>
                        {
                          pendingApprovals
                        }{" "}
                        işlem onay
                        bekliyor
                      </strong>
                    </div>

                    <Link href="/onay-merkezi">
                      Aç
                    </Link>
                  </div>
                ) : null}

                {canAccessModule("finance") &&
                (pendingCash ?? 0) >
                0 ? (
                  <div className="alertItem warning">
                    <span>
                      <Icons.wallet />
                    </span>

                    <div>
                      <strong>
                        {
                          pendingCash
                        }{" "}
                        kasa işlemi
                        bekliyor
                      </strong>

                      <small>
                        Teslim ve kasa
                        işlemlerini
                        kontrol edin.
                      </small>
                    </div>

                    <Link href="/kasa?durum=handoff_pending">
                      Aç
                    </Link>
                  </div>
                ) : null}
              </div>
            </article>

            {/* =================================================
                HIZLI ERİŞİM
            ================================================= */}

            <article
              className="dashCard quickCard"
              style={{
                gridColumn:
                  "1 / -1",
              }}
            >
              <div className="dashCardHeader">
                <div>
                  <p>
                    HIZLI ERİŞİM
                  </p>

                  <h2>
                    İhtiyacınız Olan Modüle Tek Tıkla Ulaşın
                  </h2>
                </div>
              </div>

              <div className="quickGrid">
                {visibleQuickItems.map(
                  (item) => {
                    const Icon =
                      Icons[
                        item.icon
                      ];

                    return (
                      <Link
                        key={
                          item.label
                        }
                        href={
                          item.href
                        }
                      >
                        <span>
                          <Icon />
                        </span>

                        <strong>
                          {
                            item.label
                          }
                        </strong>

                        {item.badge &&
                        item.badge >
                          0 ? (
                          <b
                            style={{
                              marginLeft:
                                "auto",

                              marginRight:
                                "8px",

                              minWidth:
                                "22px",

                              height:
                                "22px",

                              borderRadius:
                                "999px",

                              display:
                                "inline-flex",

                              alignItems:
                                "center",

                              justifyContent:
                                "center",

                              fontSize:
                                "11px",

                              padding:
                                "0 6px",

                              background:
                                "#eaf2ff",

                              color:
                                "#1769e8",
                            }}
                          >
                            {
                              item.badge
                            }
                          </b>
                        ) : null}

                        <Icons.arrow />
                      </Link>
                    );
                  }
                )}
              </div>
            </article>

            {/* =================================================
                ŞUBE DURUMU
            ================================================= */}

            {canAccessModule("branches") ? (
            <article className="dashCard branchCard">
              <div className="dashCardHeader">
                <div>
                  <h2>
                    Aktif Lokasyonlar
                  </h2>
                </div>

                <Link href="/subeler">
                  Yönet{" "}
                  <Icons.arrow />
                </Link>
              </div>

              <div className="branchList">
                {branches?.map((branch, index) => (
                  <div key={branch.id}>
                    <span className={`branchDot b${index % 4 + 1}`} />
                    <strong>{branch.name}</strong>
                    <small>Aktif</small>
                  </div>
                ))}
                {branches === null ? <p>Şube bilgileri alınamadı. Şubeler ekranından kontrol edin.</p> : branches.length === 0 ? <p>Aktif şube bulunmuyor.</p> : null}
              </div>
            </article>
            ) : null}
          </section>
        </div>
      </section>
    </main>
  );
}

