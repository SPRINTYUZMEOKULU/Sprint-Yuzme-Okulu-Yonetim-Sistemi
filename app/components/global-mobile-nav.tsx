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
        { label: "Güvenli Ödeme Talepleri", href: "/odeme-bilgileri/belgeler" },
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
    title: "PERSONEL",
    items: [{ label: "Personel & Puantaj", href: "/personel-puantaj" }],
  },
  {
    title: "İLETİŞİM / YÖNETİM",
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
      {
        label: "Uyarılar",
        href: "/uyarilar",
        children: [
          { label: "Uyarı Merkezi", href: "/uyarilar" },
          { label: "Bildirim Merkezi", href: "/bildirimler" },
          { label: "Onay Merkezi", href: "/onay-merkezi" },
        ],
      },
      {
        label: "Onay Merkezi",
        href: "/onay-merkezi",
        children: [
          { label: "Onay Merkezi", href: "/onay-merkezi" },
          { label: "Onay Kuralları", href: "/ayarlar/onay-merkezi" },
          { label: "Değişiklik ve Denetim", href: "/denetim-merkezi" },
          { label: "Kullanıcılar ve Yetkiler", href: "/kullanicilar-ve-yetkiler" },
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
      if(Array.isArray(saved)) setFavorites(saved.map(h=>h==="/ogrenciler?durum=passive"?"/ogrenciler/pasif-merkezi":h).filter(h=>menuEntries.some(e=>e.href===h)).slice(0,6));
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

      <style jsx global>{`
        .globalMobileNavBar,.globalMobileNavSpacer,.globalMobileDrawerRoot{display:none}
        @media(max-width:820px){
          .globalMobileNavSpacer{display:block;height:calc(82px + env(safe-area-inset-top))}
          .globalMobileNavBar{position:fixed;z-index:7600;left:0;right:0;top:0;display:grid;grid-template-columns:48px minmax(0,1fr) 48px;gap:10px;align-items:center;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:rgba(248,251,255,.96);border-bottom:1px solid #dfe7f2;box-shadow:0 8px 24px rgba(15,35,70,.07);backdrop-filter:blur(14px)}
          .globalMobileMenuButton,.globalMobileHomeButton{width:48px;height:48px;border-radius:14px;border:1px solid #d8e2ef;background:#fff;color:#102442;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 18px rgba(15,35,70,.07)}
          .globalMobileMenuButton{flex-direction:column;gap:5px;padding:0}.globalMobileMenuButton span{width:21px;height:2px;border-radius:999px;background:currentColor}.globalMobileHomeButton{text-decoration:none;font-size:25px;font-weight:900}
          .globalMobileSearch{min-width:0}.globalMobileSearch .searchBox{min-height:48px!important;height:48px!important;display:flex!important;align-items:center!important;gap:10px!important;padding:0 12px!important;border-radius:14px!important;background:#fff!important;border:1px solid #d8e2ef!important;box-shadow:none!important;color:#8a97aa!important}.globalMobileSearch .searchBox svg{width:18px!important;flex:0 0 18px}.globalMobileSearch .searchBox input{font-size:13px!important}.globalMobileSearch kbd{display:none!important}
          .globalMobileDrawerRoot{display:block;position:fixed;z-index:9000;inset:0}.globalMobileDrawerOverlay{position:absolute;inset:0;border:0;background:rgba(5,18,40,.46)}
          .globalMobileDrawer{position:absolute;left:0;top:0;bottom:0;width:min(92vw,430px);overflow:auto;background:#071a36;color:#fff;box-shadow:18px 0 50px rgba(0,0,0,.24);padding:calc(18px + env(safe-area-inset-top)) 14px calc(24px + env(safe-area-inset-bottom))}
          .globalMobileDrawerHead{display:flex;align-items:center;justify-content:space-between;padding:4px 6px 18px;border-bottom:1px solid rgba(255,255,255,.1)}.globalMobileDrawerHead small{display:block;color:#7fb4ff;font-weight:900;letter-spacing:2px;font-size:11px}.globalMobileDrawerHead strong{display:block;margin-top:4px;font-size:22px}.globalMobileDrawerHead button{display:grid;place-items:center;flex-shrink:0;width:40px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#fff;font-size:27px}
          .globalMobileDrawer .globalMobileSignout{margin-top:16px;border-top:1px solid rgba(255,255,255,.12);border-radius:0;color:#fca5a5}.globalMobileDrawer nav{padding-top:12px}.globalMobileDrawer section{margin:0 0 13px}.globalMobileDrawer section>p{margin:0 8px 6px;color:#6984a8;font-size:10px;font-weight:900;letter-spacing:1.6px}
          .globalMobileDrawer a,.globalMobileNavBranchButton{width:100%;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 12px;border:0;border-radius:11px;background:transparent;color:#cbd9ed;text-decoration:none;font:inherit;font-size:13px;font-weight:760;text-align:left}.globalMobileDrawer a b,.globalMobileNavBranchButton b{color:#6f91bd}.globalMobileDrawer a:hover,.globalMobileDrawer a.active,.globalMobileNavBranchButton:hover,.globalMobileNavBranchButton.active{background:rgba(38,115,221,.18);color:#fff}.globalMobileDrawer a.active,.globalMobileNavBranchButton.active{box-shadow:inset 3px 0 0 #2f80ed}
          .globalMobileAssistantLabel{display:inline-flex;align-items:center;gap:9px}.globalMobileAssistantLabel svg{flex:none}
          .globalMobileNavChildren{margin:2px 0 7px 14px;padding:4px 0 4px 10px;border-left:1px solid rgba(127,180,255,.22)}.globalMobileNavChildren a{min-height:39px;padding:8px 10px;display:grid;grid-template-columns:7px minmax(0,1fr) 15px;gap:8px;font-size:11.5px;color:#9fb3cf}.globalMobileNavChildren a i{width:5px;height:5px;border-radius:999px;background:#4e82c5;box-shadow:0 0 0 3px rgba(78,130,197,.12)}.globalMobileNavChildren a.active{background:rgba(38,115,221,.14);color:#fff;box-shadow:none}.globalMobileNavBranch.open>.globalMobileNavBranchButton{background:rgba(255,255,255,.045);color:#fff}
          .globalMobileDrawerRoot .globalMobileDrawer > nav{display:flex!important;flex-direction:column;align-items:stretch;gap:12px}
          .globalMobileDrawerRoot .globalMobileDrawer{box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden}
          .globalMobileDrawerRoot .globalMobileDrawer > nav{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
          .globalMobileDrawerRoot .globalMobileDrawerHead,.globalMobileDrawerRoot .globalMobileSignout{flex:none}
          .globalMobileDrawerRoot .sprintDrawerBrand{justify-content:flex-start;width:auto;flex:1}
          .globalMobileDrawerRoot .sprintFavoriteLinks{display:flex;flex-wrap:wrap;gap:6px}
          .globalMobileDrawerRoot .sprintFavoriteLinks a{width:auto;max-width:100%;padding:8px 12px;word-break:normal;overflow-wrap:break-word}
          .globalMobileDrawerRoot .sprintMenuRow{min-height:44px;flex-wrap:wrap}
          .globalMobileDrawerRoot .globalMobileNavChildren a{min-height:44px}
        }
      `}</style>
    </>
  );
}


