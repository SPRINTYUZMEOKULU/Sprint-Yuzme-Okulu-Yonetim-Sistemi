"use client";
import PanelBackButton from "./panel-back-button";
import {getMenu,openMenu} from "./management-menu";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import { usePathname } from "next/navigation";

type AccessResponse = {
  ok: boolean;
  role?: string;
  is_super_user?: boolean;
  allowed_modules?: string[];
};



export default function UstGezinme() {
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState("");
  const [superUser, setSuperUser] = useState(false);
  const [modules, setModules] = useState<string[]>([]);



  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(()=>controller.abort(),12000);
    async function load() {
      try {
        const response = await fetch("/api/auth/access", {
          cache: "no-store", signal: controller.signal,
          credentials: "same-origin",
        });
        const data = (await response.json()) as AccessResponse;
        if (cancelled) return;
        if (!response.ok || !data.ok || !data.role) throw new Error("Menü alınamadı");
        setRole(String(data.role || ""));
        setSuperUser(Boolean(data.is_super_user));
        setModules(Array.isArray(data.allowed_modules) ? data.allowed_modules : []);
      } catch {
        if(!cancelled) setFailed(true);
      } finally {
        window.clearTimeout(timer);
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [attempt]);

  const fullAccess = role === "owner" || superUser || modules.includes("*");
  const visibleItems = useMemo(
    () => getMenu({role,full:fullAccess,modules}),
    [role, fullAccess, modules],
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
            ) : failed ? (
              <button type="button" onClick={()=>{setFailed(false);setLoading(true);setAttempt(n=>n+1)}}>Menü yüklenemedi · Tekrar dene</button>
            ) : (
              visibleItems.map((item) => (
                <Link key={item.href} href={item.href} aria-current={active(item.href) ? "page" : undefined} className={active(item.href) ? "active" : ""}>{item.label}</Link>
              ))
            )}
          </nav>

          <button className="navStep" disabled={!edges.right} type="button" onClick={()=>shiftMenu(1)} aria-label="Sonraki menü bağlantıları"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
          <div className="navActions">
            <button className="sprintAllNav" type="button" disabled={loading || failed} onClick={()=>openMenu({role,full:fullAccess,modules})}>Tüm menü</button>

            <button type="button" className="logout" onClick={logout} disabled={loggingOut}>
              <b>↪</b>
              <span>{loggingOut ? "Çıkılıyor…" : "Güvenli Çıkış"}</span>
            </button>
          </div>
        </div>
      </header>




    </>
  );
}
