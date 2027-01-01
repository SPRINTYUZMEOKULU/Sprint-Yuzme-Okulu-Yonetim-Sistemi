"use client";
import { Icons } from "@/app/components/dashboard-icons";
import UiIcon from "@/app/components/ui-icon";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import PanelBackButton from "./panel-back-button";
import GlobalSearch from "@/app/components/global-search";

import {getMenu,type Access} from "./management-menu";
import "./shared-menu.css";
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
  const enabled=managementRequests ? pathname==="/veli-talepleri" : pathname==="/"||!shouldHide(pathname);
  const [access,setAccess]=useState<Access|null>(null);
  const [badges,setBadges]=useState<Record<string,number>>({});
  const [failed,setFailed]=useState(false);
  const groups=useMemo(()=>{
    const rows=access?getMenu(access):[];
    return Array.from(new Set(rows.map(r=>r.group))).map(title=>({title,items:rows.filter(r=>r.group===title)}));
  },[access]);
  const menuEntries = useMemo(()=>Array.from(new Map(groups.flatMap(group=>group.items.flatMap(item=>[...(item.children || []),item])).map(item=>[item.href,item] as const)).values()),[groups]);
  const initialBranch = useMemo(() => {
    const items = groups.flatMap(group => group.items);
    const owner = items.filter(item => isActive(pathname, item.href))
      .sort((a,b) => b.href.length - a.href.length)[0];
    return owner?.href ?? items.find(item => item.children?.some(child => isActive(pathname, child.href)))?.href ?? null;
  }, [pathname,groups]);

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(initialBranch);

  useEffect(() => {
    setOpen(false);
    setAccess(null);
    setBadges({});
  }, [pathname]);
  useEffect(()=>{ setExpanded(initialBranch) },[initialBranch,open]);
  useEffect(()=>{
    if(!enabled)return;
    function show(event:Event){
      const detail=(event as CustomEvent).detail;
      setAccess(detail.access);setBadges(detail.badges||{});setOpen(true);
    }
    window.addEventListener("sprint:nav",show);
    return ()=>window.removeEventListener("sprint:nav",show);
  },[enabled]);
  useEffect(()=>{
    if(!open)return;
    const before=document.documentElement.style.overflow;
    document.documentElement.style.overflow="hidden";
    const controller=new AbortController();
    if(!access){
      setFailed(false);
      fetch("/api/auth/access",{cache:"no-store",signal:controller.signal}).then(r=>r.json()).then(data=>{
        if(!data.ok)throw Error();
        if(!controller.signal.aborted)setAccess({role:data.role,full:data.role==="owner"||!!data.is_super_user,modules:data.allowed_modules||[]});
      }).catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    }
    return ()=>{controller.abort();document.documentElement.style.overflow=before};
  },[open,access]);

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
  },[open,menuEntries]);
  function toggleFavorite(href:string) {
    const next=favorites.includes(href)?favorites.filter(h=>h!==href):[...favorites,href].slice(0,6);
    setFavorites(next);
    try { localStorage.setItem(menuKey,JSON.stringify(next)); } catch {}
  }
  const matches=menuEntries.filter(item=>normalizeMenu(item.label).includes(normalizeMenu(query)));
  if (!enabled) return null;

  return (
    <>
      {pathname!=="/"&&<><div className="globalMobileNavSpacer sprintNavSpace" />
      <header className="globalMobileNavBar sprintNav">
        <button type="button" className="globalMobileMenuButton" onClick={() => setOpen(true)} aria-label="Ana menüyü aç" aria-expanded={open}>
          <UiIcon name="menu" size={22}/>
        </button>
        <Link href="/" aria-label="SprintOS ana sayfa" style={{justifySelf:"center",display:"inline-flex"}}>
          <img className="sprintNavLogo" src="/sprint-logo.png?v=6" width={64} height={64} alt="Sprint Yüzme Okulu"/>
        </Link>
        <PanelBackButton className="globalMobileHomeButton"/>
        <div className="globalMobileSearch">{pathname==="/veliler"||pathname==="/veli-talepleri"?<Suspense fallback={null}><ScopedLookup path={pathname}/></Suspense>:<GlobalSearch />}</div>
      </header></>}

      {open ? (
        <div className="globalMobileDrawerRoot" style={{display:"block",position:"fixed",inset:0,zIndex:99999}}>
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
              {!access&&<p role="status">{failed?"Menü yüklenemedi. Kapatıp tekrar açın.":"Menü hazırlanıyor…"}</p>}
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
                    const SymbolIcon=Icons[item.icon];
                    const label=<span className="sharedMenuLabel"><SymbolIcon width={19} height={19}/>{item.label}{badges[item.href]>0&&<strong>{badges[item.href]}</strong>}</span>;
                    const hasChildren = Boolean(item.children?.length);
                    const active = item.href === initialBranch;
                    const selectedChild = active ? item.children?.filter(child => {
                      const [path, queryString] = child.href.split("?");
                      return pathname === path && Array.from(new URLSearchParams(queryString)).every(([key,value]) => new URLSearchParams(locationSearch).get(key) === value);
                    }).sort((a,b) => b.href.length-a.href.length)[0] : undefined;
                    const isExpanded = expanded === item.href;

                    if (!hasChildren) {
                      return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={active ? "active" : ""}>
                        {label}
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
                          {label}<UiIcon name={isExpanded ? "chevronUp" : "chevronDown"} size={18}/>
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



function ScopedLookup({path}:{path:string}){
 const params=useSearchParams();
 const requests=path==="/veli-talepleri";
 return <form action={path} style={{display:"flex",width:"100%",background:"white",border:"1px solid #abc7ef",borderRadius:14,padding:4}}>
 {(requests?["filter","student","guardian","sort"]:["status","branch","group","link"]).map(k=>params.get(k)?<input key={k} type="hidden" name={k} value={params.get(k)!}/>:null)}
 <input style={{minWidth:0,flex:1,fontSize:16,border:0,padding:"0 8px",background:"white",color:"#12345b"}} type="search" name="q" key={params.toString()} defaultValue={params.get("q")||""} placeholder={requests?"Veli, öğrenci veya talep no ara":"Veli listesinde ara"} aria-label={requests?"Taleplerde ara":"Veli listesinde ara"}/>
 <button type="submit" style={{background:"#0861dd",color:"white",border:0,borderRadius:11,width:46,height:40}} aria-label="Ara"><svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg></button></form>
}
