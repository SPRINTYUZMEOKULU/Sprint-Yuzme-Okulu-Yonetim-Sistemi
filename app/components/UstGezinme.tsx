"use client";
import PanelBackButton from "./panel-back-button";
import UiIcon from "@/app/components/ui-icon";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { usePathname } from "next/navigation";

type MenuItem = { label: string; href: string; moduleKey: string };
type AccessResponse = {
  ok: boolean;
  role?: string;
  is_super_user?: boolean;
  allowed_modules?: string[];
};

const menuItems: MenuItem[] = [
  { label: "Ana Sayfa", href: "/", moduleKey: "dashboard" },
  { label: "Ön Kayıtlar", href: "/on-kayitlar", moduleKey: "preregistration" },
  { label: "Deneme Dersleri", href: "/deneme-dersleri", moduleKey: "preregistration" },
  { label: "Öğrenciler", href: "/ogrenciler", moduleKey: "students" },
  { label: "Veliler", href: "/veliler", moduleKey: "students" },
  { label: "Veli Talepleri", href: "/veli-talepleri", moduleKey: "students" },
  { label: "Portal İçerikleri", href: "/veliler/icerik", moduleKey: "students" },
  { label: "Şubeler", href: "/subeler", moduleKey: "branches" },
  { label: "Gruplar", href: "/gruplar", moduleKey: "groups" },
  { label: "Ders Programı", href: "/ders-programi", moduleKey: "schedule" },
  { label: "Operasyon Planı", href: "/operasyon-plani", moduleKey: "operations" },
  { label: "Yoklama", href: "/yoklama", moduleKey: "attendance" },
  { label: "Antrenörler", href: "/personel-puantaj", moduleKey: "attendance" },
  { label: "Ödemeler", href: "/odemeler", moduleKey: "finance" },
  { label: "Kasa", href: "/kasa", moduleKey: "finance" },
  { label: "Fatura Merkezi", href: "/fatura-merkezi", moduleKey: "finance" },
  { label: "Raporlar", href: "/raporlar", moduleKey: "reports" },
  { label: "Değişiklik ve Denetim", href: "/denetim-merkezi", moduleKey: "permissions" },
  { label: "Onay Merkezi", href: "/onay-merkezi", moduleKey: "permissions" },
  { label: "Kullanıcılar ve Yetkiler", href: "/kullanicilar-ve-yetkiler", moduleKey: "permissions" },
];

export default function UstGezinme() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState("");
  const [superUser, setSuperUser] = useState(false);
  const [modules, setModules] = useState<string[]>([]);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    document.documentElement.classList.toggle("topMenuOpen", menuOpen);
    return () => document.documentElement.classList.remove("topMenuOpen");
  }, [menuOpen]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/auth/access", {
          cache: "no-store",
          credentials: "same-origin",
        });
        const data = (await response.json()) as AccessResponse;
        if (cancelled || !response.ok || !data.ok) return;
        setRole(String(data.role || ""));
        setSuperUser(Boolean(data.is_super_user));
        setModules(Array.isArray(data.allowed_modules) ? data.allowed_modules : []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const fullAccess = role === "owner" || superUser || modules.includes("*");
  const visibleItems = useMemo(
    () => (fullAccess ? menuItems : menuItems.filter((item) => modules.includes(item.moduleKey))),
    [fullAccess, modules],
  );

  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  const menuRef = useRef<HTMLElement>(null);
  const [edges,setEdges]=useState({left:false,right:false});
  useEffect(()=>{
    const el=menuRef.current;
    if(!el||loading)return;
    function update(){
      if(!el)return;
      const left=el.scrollLeft>1, right=el.scrollWidth-el.clientWidth-el.scrollLeft>1;
      setEdges(old=>old.left===left&&old.right===right?old:{left,right});
    }
    const current=el.querySelector("a.active");
    if(current && el.clientWidth){
      const box=current.getBoundingClientRect(), outer=el.getBoundingClientRect();
      if(box.left<outer.left||box.right>outer.right)el.scrollLeft+=box.left-outer.left-(outer.width-box.width)/2;
    }
    update();
    const observer=new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll",update,{passive:true});
    return ()=>{observer.disconnect();el.removeEventListener("scroll",update)};
  },[pathname,loading,visibleItems]);
  function shiftMenu(dir:number){
    const el=menuRef.current;
    if(el)el.scrollBy({left:dir*Math.max(100,el.clientWidth-130),behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
  }

  function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    window.location.href = "/auth/signout";
  }

  return (
    <>
      <header className="proTopNav">
        <div className="proTopNavInner">
          <PanelBackButton className="navIcon back"/>

          <Link href="/" className="navBrand">
            <span className="navLogo">
              <Image src="/sprint-logo.png?v=6" alt="Sprint Yüzme Okulu" width={38} height={38} priority />
            </span>
            <span className="navBrandText">
              <strong>SPRİNT YÜZME OKULU</strong>
              <small>SprintOS Yönetim Paneli</small>
            </span>
          </Link>

          <button className="navStep" disabled={!edges.left} type="button" onClick={()=>shiftMenu(-1)} aria-label="Önceki menü bağlantıları"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
          <nav ref={menuRef} className="desktopLinks" aria-label="Ana menü">
            {loading ? (
              <span className="navLoading">Menü hazırlanıyor…</span>
            ) : (
              visibleItems.map((item) => (
                <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""}>{item.label}</Link>
              ))
            )}
          </nav>

          <button className="navStep" disabled={!edges.right} type="button" onClick={()=>shiftMenu(1)} aria-label="Sonraki menü bağlantıları"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
          <div className="navActions">
            <button
              type="button"
              className={`hamburger ${menuOpen ? "open" : ""}`}
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={menuOpen ? "Menüyü kapat" : "Menüyü aç"}
              aria-expanded={menuOpen}
            >
              <span /><span /><span />
            </button>

            <button type="button" className="logout" onClick={logout} disabled={loggingOut}>
              <b>↪</b>
              <span>{loggingOut ? "Çıkılıyor…" : "Güvenli Çıkış"}</span>
            </button>
          </div>
        </div>
      </header>

      <button type="button" className={`menuShade ${menuOpen ? "open" : ""}`} onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat" />

      <aside className={`mobileDrawer ${menuOpen ? "open" : ""}`}>
        <header>
          <div>
            <small>SPRİNT YÜZME OKULU</small>
            <strong>Yönetim Menüsü</strong>
          </div>
          <button type="button" onClick={() => setMenuOpen(false)} aria-label="Menüyü kapat"><UiIcon name="close" size={20}/></button>
        </header>
        <nav>
          {visibleItems.map((item) => (
            <Link key={item.href} href={item.href} className={active(item.href) ? "active" : ""}>
              <span>{item.label}</span><UiIcon name="chevronRight" size={16}/>
            </Link>
          ))}
        </nav>
        <button type="button" className="drawerLogout" onClick={logout} disabled={loggingOut}>
          {loggingOut ? "Çıkış yapılıyor…" : "Güvenli Çıkış"}
        </button>
      </aside>


    </>
  );
}
