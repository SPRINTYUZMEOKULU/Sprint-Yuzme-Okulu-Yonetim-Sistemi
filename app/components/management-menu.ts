import type { Icons } from "./dashboard-icons";
import type { UserRole } from "@/lib/auth/profile";
type MenuItem = {
  label: string;
  href: string;
  roles: UserRole[];
  icon: keyof typeof Icons;
  group: string;
  moduleKey: string;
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
    label: "Telafi Merkezi",
    href: "/telafi-yonetimi",
    roles: management,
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


const sidebarBranches: Record<string, Array<{ label: string; href: string }>> = {
  "/on-kayitlar": [
    { label: "Yeni Ön Kayıt", href: "/on-kayit" },
    { label: "Ön Kayıt Merkezi", href: "/on-kayitlar" },
    { label: "Deneme Dersleri", href: "/deneme-dersleri" },
    { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
    { label: "Ön Kayıt Form Ayarları", href: "/ayarlar/on-kayit-formu" },
  ],
  "/ogrenciler": [
    { label: "Öğrenci Merkezi", href: "/ogrenciler" },
    { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
    { label: "Başlayacak Kursiyerler", href: "/baslayacak-kursiyerler" },
    { label: "Kayıt Yenileme Merkezi", href: "/kayit-yenilemeleri" },
    { label: "Aktif Öğrenciler", href: "/ogrenciler?durum=active" },
    { label: "Pasif / Arşiv", href: "/ogrenciler/pasif-merkezi" },
    { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
  ],
  "/veliler": [
    { label: "Veli Merkezi", href: "/veliler" },
    { label: "Veli Talepleri", href: "/veli-talepleri" },
    { label: "Portal İçerikleri", href: "/veliler/icerik" },
  ],
  "/subeler": [
    { label: "Şube Merkezi", href: "/subeler" },
    { label: "Gruplar", href: "/gruplar" },
    { label: "Ders Programı", href: "/ders-programi" },
  ],
  "/gruplar": [
    { label: "Grup Merkezi", href: "/gruplar" },
    { label: "Seviye Yönetimi", href: "/ayarlar/seviyeler" },
    { label: "Ders Programı", href: "/ders-programi" },
    { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
  ],
  "/ders-programi": [
    { label: "Ders Programı", href: "/ders-programi" },
    { label: "Operasyon Planı", href: "/operasyon-plani" },
    { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
    { label: "Yoklama", href: "/yoklama" },
  ],
  "/operasyon-plani": [
    { label: "Operasyon Planı", href: "/operasyon-plani" },
    { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
    { label: "Ders Programı", href: "/ders-programi" },
    { label: "Yoklama", href: "/yoklama" },
  ],
  "/yoklama": [
    { label: "Yoklama Merkezi", href: "/yoklama" },
    { label: "Ders Programı", href: "/ders-programi" },
    { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
  ],
  "/paketler": [
    { label: "Paket Yönetimi", href: "/paketler" },
    { label: "Ödemeler", href: "/odemeler" },
    { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
  ],
  "/kasa": [
    { label: "Günlük Kasa", href: "/kasa" },
    { label: "Ödeme Merkezi", href: "/odemeler" },
  ],
  "/fatura-merkezi": [
    { label: "Fatura Merkezi", href: "/fatura-merkezi" },
    { label: "Kesilen Faturalar", href: "/fatura-merkezi?tab=issued" },
    { label: "VakıfBank Excel Yükle", href: "/fatura-merkezi/banka" },
    { label: "Güvenli Ödeme Talepleri", href: "/fatura-merkezi/guvenli" },
  ],
  "/odemeler": [
    { label: "Fatura Merkezi", href: "/fatura-merkezi" },
    { label: "Ödeme Merkezi", href: "/odemeler" },
    { label: "Günlük Kasa", href: "/kasa" },
    { label: "Paketler", href: "/paketler" },
    { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
  ],
  "/hazir-mesajlar": [
    { label: "Hazır Mesajlar", href: "/hazir-mesajlar" },
    { label: "Bildirimler", href: "/bildirimler" },
    { label: "Mesaj Ayarları", href: "/ayarlar/mesajlar" },
  ],
  "/bildirimler": [
    { label: "Bildirim Merkezi", href: "/bildirimler" },
    { label: "Uyarılar", href: "/uyarilar" },
    { label: "Bildirim Ayarları", href: "/ayarlar/bildirimler" },
  ],
  "/uyarilar": [
    { label: "Uyarı Merkezi", href: "/uyarilar" },
    { label: "Bildirim Merkezi", href: "/bildirimler" },
  ],
  "/onay-merkezi": [
    { label: "Onay Merkezi", href: "/onay-merkezi" },
    { label: "Onay Kuralları", href: "/ayarlar/onay-merkezi" },
    { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
  ],
  "/kullanicilar-ve-yetkiler": [
    { label: "Kullanıcılar ve Yetkiler", href: "/kullanicilar-ve-yetkiler" },
    { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
  ],
  "/raporlar": [
    { label: "Rapor Merkezi", href: "/raporlar" },
    { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
  ],
  "/ayarlar": [
    { label: "Ayarlar Merkezi", href: "/ayarlar" },
    { label: "Ön Kayıt Formu", href: "/ayarlar/on-kayit-formu" },
    { label: "Mesaj Ayarları", href: "/ayarlar/mesajlar" },
    { label: "Bildirim Ayarları", href: "/ayarlar/bildirimler" },
    { label: "Onay Kuralları", href: "/ayarlar/onay-merkezi" },
  ],
};


export type Access = { role:string; full:boolean; modules:string[] };
export function getMenu({role,full,modules}:Access){
  const visible = menu.filter(item=>item.roles.includes(role as UserRole) &&
    (item.href==="/yapay-zeka"||full||modules.includes("*")||modules.includes(item.moduleKey)));
  const allowed = new Set(visible.map(i=>i.href));
  const targets:Record<string,string>={"/denetim-merkezi":"/kullanicilar-ve-yetkiler","/veliler/icerik":"/veliler","/veli-talepleri":"/veliler","/deneme-dersleri":"/on-kayitlar"};
  return visible.map(item=>({...item,children:(sidebarBranches[item.href]||[]).filter(child=>{
    const path=child.href.split("?")[0];
    const parent=targets[path]||menu.filter(i=>path===i.href||path.startsWith(i.href+"/")).sort((a,b)=>b.href.length-a.href.length)[0]?.href;
    return !parent||allowed.has(parent);
  })}));
}
export function openMenu(access:Access,badges:Record<string,number>={}){
 window.dispatchEvent(new CustomEvent("sprint:nav",{detail:{access,badges}}));
}
