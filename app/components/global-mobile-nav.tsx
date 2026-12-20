"use client";
import { Icons } from "@/app/components/dashboard-icons";
import UiIcon from "@/app/components/ui-icon";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import PanelBackButton from "./panel-back-button";
import GlobalSearch from "@/app/components/global-search";

type Child = { label: string; href: string };
type NavItem = { label: string; href: string; children?: Child[] };
type NavGroup = { title: string; items: NavItem[] };

const groups: NavGroup[] = [
  {
    title: "GENEL",
    items: [
      { label: "Ana Sayfa", href: "/" },
      { label: "Yapay Zekâ Asistanı", href: "/yapay-zeka" },
      {
        label: "Ön Kayıtlar",
        href: "/on-kayitlar",
        children: [
          { label: "Yeni Ön Kayıt", href: "/on-kayit" },
          { label: "Ön Kayıt Merkezi", href: "/on-kayitlar" },
    { label: "Deneme Dersleri", href: "/deneme-dersleri" },
          { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
          { label: "Ön Kayıt Form Ayarları", href: "/ayarlar/on-kayit-formu" },
        ],
      },
      { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
      {
        label: "Öğrenciler",
        href: "/ogrenciler",
        children: [
          { label: "Öğrenci Merkezi", href: "/ogrenciler" },
          { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
          { label: "Başlayacak Kursiyerler", href: "/baslayacak-kursiyerler" },
          { label: "Kayıt Yenileme Merkezi", href: "/kayit-yenilemeleri" },
          { label: "Aktif Öğrenciler", href: "/ogrenciler?durum=active" },
          { label: "Pasif / Arşiv", href: "/ogrenciler/pasif-merkezi" },
          { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
        ],
      },
      {
        label: "Veliler",
        href: "/veliler",
        children: [
          { label: "Veli Merkezi", href: "/veliler" },
          { label: "Veli Talepleri", href: "/veli-talepleri" },
          { label: "Portal İçerikleri", href: "/veliler/icerik" },
        ],
      },
    ],
  },
  {
    title: "EĞİTİM",
    items: [
      {
        label: "Şubeler",
        href: "/subeler",
        children: [
          { label: "Şube Merkezi", href: "/subeler" },
          { label: "Gruplar", href: "/gruplar" },
          { label: "Ders Programı", href: "/ders-programi" },
        ],
      },
      {
        label: "Gruplar",
        href: "/gruplar",
        children: [
          { label: "Grup Merkezi", href: "/gruplar" },
          { label: "Ders Programı", href: "/ders-programi" },
          { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
        ],
      },
      {
        label: "Ders Programı",
        href: "/ders-programi",
        children: [
          { label: "Ders Programı", href: "/ders-programi" },
          { label: "Operasyon Planı", href: "/operasyon-plani" },
          { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
          { label: "Yoklama", href: "/yoklama" },
        ],
      },
      {
        label: "Operasyon Planı",
        href: "/operasyon-plani",
        children: [
          { label: "Operasyon Planı", href: "/operasyon-plani" },
          { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
          { label: "Ders Programı", href: "/ders-programi" },
          { label: "Yoklama", href: "/yoklama" },
        ],
      },
      {
        label: "Yoklama",
        href: "/yoklama",
        children: [
          { label: "Yoklama Merkezi", href: "/yoklama" },
          { label: "Ders Programı", href: "/ders-programi" },
          { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
        ],
      },
      { label: "Ders İptali / Telafi", href: "/ders-operasyonlari" },
          { label: "İşlem Geçmişi / Sonuçlar", href: "/ders-operasyonlari/gecmis" },
    ],
  },
  {
    title: "FİNANS",
    items: [
      { label: "Fatura Merkezi", href: "/fatura-merkezi", children: [
        { label: "Fatura Merkezi", href: "/fatura-merkezi" },
        { label: "Kesilen Faturalar", href: "/fatura-merkezi?tab=issued" },
        { label: "VakıfBank Excel Yükle", href: "/fatura-merkezi/banka" },
        { label: "Güvenli Ödeme Talepleri", href: "/fatura-merkezi/guvenli" },
      ] },
      {
        label: "Paketler",
        href: "/paketler",
        children: [
          { label: "Paket Yönetimi", href: "/paketler" },
          { label: "Ödemeler", href: "/odemeler" },
          { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
        ],
      },
      {
        label: "Ödemeler",
        href: "/odemeler",
        children: [
          { label: "Ödeme Merkezi", href: "/odemeler" },
          { label: "Günlük Kasa", href: "/kasa" },
          { label: "Paketler", href: "/paketler" },
          { label: "Kesin Kayıt Merkezi", href: "/kesin-kayit-merkezi" },
        ],
      },
      {
        label: "Günlük Kasa",
        href: "/kasa",
        children: [
          { label: "Günlük Kasa", href: "/kasa" },
          { label: "Ödeme Merkezi", href: "/odemeler" },
        ],
      },
    ],
  },
  {
    title: "EKİP",
    items: [{ label: "Antrenörler", href: "/personel-puantaj" }],
  },
  {
    title: "İLETİŞİM",
    items: [
      {
        label: "Hazır Mesajlar",
        href: "/hazir-mesajlar",
        children: [
          { label: "Hazır Mesajlar", href: "/hazir-mesajlar" },
          { label: "Bildirimler", href: "/bildirimler" },
          { label: "Mesaj Ayarları", href: "/ayarlar/mesajlar" },
        ],
      },
      {
        label: "Bildirimler",
        href: "/bildirimler",
        children: [
          { label: "Bildirim Merkezi", href: "/bildirimler" },
          { label: "Uyarılar", href: "/uyarilar" },
          { label: "Bildirim Ayarları", href: "/ayarlar/bildirimler" },
        ],
      },
    ],
  },
  {
    title: "YÖNETİM",
    items: [
      {
        label: "Uyarılar",
        href: "/uyarilar",
        children: [
          { label: "Uyarı Merkezi", href: "/uyarilar" },
          { label: "Bildirim Merkezi", href: "/bildirimler" },
        ],
      },
      {
        label: "Onay Merkezi",
        href: "/onay-merkezi",
        children: [
          { label: "Onay Merkezi", href: "/onay-merkezi" },
          { label: "Onay Kuralları", href: "/ayarlar/onay-merkezi" },
          { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
        ],
      },
      {
        label: "Kullanıcılar ve Yetkiler",
        href: "/kullanicilar-ve-yetkiler",
        children: [
          { label: "Kullanıcılar ve Yetkiler", href: "/kullanicilar-ve-yetkiler" },
          { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
        ],
      },
      {
        label: "Raporlar",
        href: "/raporlar",
        children: [
          { label: "Rapor Merkezi", href: "/raporlar" },
          { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
        ],
      },
      {
        label: "Ayarlar",
        href: "/ayarlar",
        children: [
          { label: "Ayarlar Merkezi", href: "/ayarlar" },
          { label: "Ön Kayıt Formu", href: "/ayarlar/on-kayit-formu" },
          { label: "Mesaj Ayarları", href: "/ayarlar/mesajlar" },
          { label: "Bildirim Ayarları", href: "/ayarlar/bildirimler" },
          { label: "Onay Kuralları", href: "/ayarlar/onay-merkezi" },
        ],
      },
    ],
  },
];

const menuEntries = Array.from(new Map(groups.flatMap(group=>group.items.flatMap(item=>[...(item.children || []),item])).map(item=>[item.href,item] as const)).values());
const menuKey = "sprintos:menu-favorites:v1";
const normalizeMenu = (s:string)=>s.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").trim();

function shouldHide(pathname: string) {
  if (pathname === "/" || pathname.startsWith("/veli-")) return true;
  return ["/yetkisiz", "/portal-rehberi", "/portal-sifre", "/s", "/login", "/giris", "/odeme-belge", "/on-kayit", "/veli-paneli", "/veli-giris", "/reset-password", "/sifremi-unuttum"].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function cleanHref(href: string) {
  return href.split("?")[0];
}

function isActive(pathname: string, href: string) {
  const clean = cleanHref(href);
  if (clean === "/") return pathname === "/";
  return pathname === clean || pathname.startsWith(`${clean}/`);
}


export default function GlobalMobileNav({ managementRequests = false }: { managementRequests?: boolean } = {}) {
  const pathname = usePathname() || "/";
  const initialBranch = useMemo(() => {
    const items = groups.flatMap(group => group.items);
    const owner = items.filter(item => isActive(pathname, item.href))
      .sort((a,b) => b.href.length - a.href.length)[0];
    return owner?.href ?? items.find(item => item.children?.some(child => isActive(pathname, child.href)))?.href ?? null;
  }, [pathname]);

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(initialBranch);

  useEffect(() => {
    setOpen(false);
    setExpanded(initialBranch);
  }, [pathname, initialBranch]);

  const [locationSearch,setLocationSearch]=useState("");
  const [query,setQuery]=useState("");
  const [editing,setEditing]=useState(false);
  const [favorites,setFavorites]=useState<string[]>(["/ogrenciler","/yoklama","/kasa"]);
  useEffect(()=>{
    if(!open){ setQuery(""); setEditing(false); return; }
    setLocationSearch(window.location.search);
    try {
      const saved=JSON.parse(localStorage.getItem(menuKey) || "null");
      if(Array.isArray(saved)) setFavorites(saved.map(h=>h==="/odeme-bilgileri/belgeler"?"/fatura-merkezi/guvenli":h==="/ogrenciler?durum=passive"?"/ogrenciler/pasif-merkezi":h).filter(h=>menuEntries.some(e=>e.href===h)).slice(0,6));
    } catch {}
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(false)};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[open]);
  function toggleFavorite(href:string) {
    const next=favorites.includes(href)?favorites.filter(h=>h!==href):[...favorites,href].slice(0,6);
    setFavorites(next);
    try { localStorage.setItem(menuKey,JSON.stringify(next)); } catch {}
  }
  const matches=menuEntries.filter(item=>normalizeMenu(item.label).includes(normalizeMenu(query)));
  if (managementRequests ? pathname !== "/veli-talepleri" : shouldHide(pathname)) return null;

  return (
    <>
      <div className="globalMobileNavSpacer sprintNavSpace" />
      <header className="globalMobileNavBar sprintNav">
        <button type="button" className="globalMobileMenuButton" onClick={() => setOpen(true)} aria-label="Ana menüyü aç" aria-expanded={open}>
          <UiIcon name="menu" size={22}/>
        </button>
        <Link href="/" aria-label="SprintOS ana sayfa" style={{justifySelf:"center",display:"inline-flex"}}>
          <img className="sprintNavLogo" src="/sprint-logo.png?v=6" width={64} height={64} alt="Sprint Yüzme Okulu"/>
        </Link>
        <PanelBackButton className="globalMobileHomeButton"/>
        <div className="globalMobileSearch"><GlobalSearch /></div>
      </header>

      {open ? (
        <div className="globalMobileDrawerRoot">
          <button className="globalMobileDrawerOverlay" onClick={() => setOpen(false)} aria-label="Menüyü kapat" />
          <aside className="globalMobileDrawer" aria-label="SPRİNT Yüzme Okulu ana menü">
            <div className="globalMobileDrawerHead">
              <Link href="/" className="sprintDrawerBrand" aria-label="Sprint Yüzme Okulu ana sayfa">
                <img src="/sprint-logo.png?v=6" alt="" width={48} height={48} />
                <span><strong>SPRİNT YÜZME OKULU</strong><small>SprintOS Yönetim Paneli</small></span>
              </Link>
              <button type="button" onClick={() => setOpen(false)} aria-label="Menüyü kapat"><UiIcon name="close" size={20}/></button>
            </div>
            <nav onClick={event=>{if((event.target as Element).closest("a"))setOpen(false)}}>
              <div className="sprintMenuTools">
                <input type="search" placeholder="İşlem ara" aria-label="Menüde işlem ara" value={query} onChange={event=>setQuery(event.target.value)} />
                <div className="sprintMenuRow"><strong>Favoriler · {favorites.length}/6</strong>
                  <button type="button" aria-pressed={editing} onClick={()=>{setEditing(!editing);setQuery("")}}>{editing?"Bitti":"Düzenle"}</button>
                </div>
                {!editing && !query && <div className="sprintFavoriteLinks">{favorites.map(href=>{
                  const item=menuEntries.find(e=>e.href===href);
                  return item?<Link prefetch={false} key={href} href={href}>{item.label}</Link>:null;
                })}</div>}
                {(editing || query) && matches.length===0 && <p role="status">Eşleşen işlem yok.</p>}
                {(editing || query) && matches.map(item=>editing?
                  <button type="button" key={item.href} aria-pressed={favorites.includes(item.href)} disabled={!favorites.includes(item.href)&&favorites.length>=6} onClick={()=>toggleFavorite(item.href)}>
                    <span>{item.label}</span><span>{favorites.includes(item.href)?"★":"☆"}</span>
                  </button>:<Link prefetch={false} key={item.href} href={item.href}>{item.label}<UiIcon name="chevronRight" size={16}/></Link>)}
              </div>
              {!editing && !query && groups.map((group) => (
                <section key={group.title}>
                  <p>{group.title}</p>
                  {group.items.map((item) => {
                    const hasChildren = Boolean(item.children?.length);
                    const active = item.href === initialBranch;
                    const selectedChild = active ? item.children?.filter(child => {
                      const [path, queryString] = child.href.split("?");
                      return pathname === path && Array.from(new URLSearchParams(queryString)).every(([key,value]) => new URLSearchParams(locationSearch).get(key) === value);
                    }).sort((a,b) => b.href.length-a.href.length)[0] : undefined;
                    const isExpanded = expanded === item.href;

                    if (!hasChildren) {
                      return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "active" : ""}>
                        {item.href === "/yapay-zeka" ? <span className="globalMobileAssistantLabel"><Icons.assistant width={18} height={18}/>{item.label}</span> : item.label}
                        <UiIcon name="chevronRight" size={16}/>
                      </Link>;
                    }

                    return (
                      <div key={item.href} className={`globalMobileNavBranch ${isExpanded ? "open" : ""}`}>
                        <button
                          type="button"
                          className={`globalMobileNavBranchButton ${active ? "active" : ""}`}
                          onClick={() => setExpanded(isExpanded ? null : item.href)}
                          aria-expanded={isExpanded}
                        >
                          <span>{item.label}</span><UiIcon name={isExpanded ? "chevronUp" : "chevronDown"} size={18}/>
                        </button>
                        {isExpanded ? (
                          <div className="globalMobileNavChildren">
                            {item.children!.map((child) => (
                              <Link key={`${item.href}-${child.href}-${child.label}`} href={child.href} aria-current={child === selectedChild ? "page" : undefined} className={child === selectedChild ? "active" : ""}>
                                <i /><span>{child.label}</span><UiIcon name="chevronRight" size={16}/>
                              </Link>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </section>
              ))}
            </nav>
            <a href="/auth/signout" className="globalMobileSignout">Güvenli Çıkış <UiIcon name="logout" size={18}/></a>
          </aside>
        </div>
      ) : null}


    </>
  );
}


