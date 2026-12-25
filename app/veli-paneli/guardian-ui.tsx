"use client";
import { sprintAgeLabel } from "@/lib/sprint-age";

import { Icons } from "@/app/components/dashboard-icons";
import UiIcon from "@/app/components/ui-icon";

import {useState} from "react";
import GuardianNotifications from "./guardian-notifications";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { GuardianStudent } from "@/lib/guardian/data";
import GuardianAutoRefresh from "./guardian-auto-refresh";

type IconName = "home" | "calendar" | "progress" | "wallet" | "message" | "bell" | "document" | "request" | "logout" | "swimmer" | "location" | "key" | "book" | "assistant";

export function GuardianIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  if (name === "assistant") return <Icons.assistant width={size} height={size}/>;
  if (name === "key" || name === "book") return <UiIcon name={name} size={size}/>;
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "home") return <svg {...common}><path d="m3 10 9-7 9 7"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-7h6v7"/></svg>;
  if (name === "calendar") return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/></svg>;
  if (name === "progress") return <svg {...common}><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/><path d="m4 7 6-4 6 5 5-3"/></svg>;
  if (name === "wallet") return <svg {...common}><path d="M4 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6Z"/><path d="M16 11h5v5h-5a2.5 2.5 0 0 1 0-5ZM5 6V4h11"/></svg>;
  if (name === "message") return <svg {...common}><path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4Z"/><path d="M8 9h8M8 13h5"/></svg>;
  if (name === "bell") return <svg {...common}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>;
  if (name === "document") return <svg {...common}><path d="M6 2h8l4 4v16H6Z"/><path d="M14 2v5h5M9 12h6M9 16h6"/></svg>;
  if (name === "request") return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2M8 12h1"/></svg>;
  if (name === "logout") return <svg {...common}><path d="M10 17l5-5-5-5M15 12H3"/><path d="M13 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg>;
  if (name === "location") return <svg {...common}><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>;
  return <svg {...common}><path d="M2 15c3-2 5-2 8 0s5 2 8 0 4-2 4-2"/><path d="M6 11c1.5-2 3.5-3 6-3l3-3"/><circle cx="16.5" cy="4" r="1.5"/><path d="m10 8 3 4"/></svg>;
}

const navItems: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/veli-paneli", label: "Genel Bakış", icon: "home" },
  { href: "/veli-devam", label: "Dersler & Yoklama", icon: "calendar" },
  { href: "/veli-gelisim", label: "Gelişim", icon: "progress" },
  { href: "/veli-odemeler", label: "Ödemeler", icon: "wallet" },
  { href: "/veli-mesajlar", label: "Mesajlar", icon: "message" },
  { href: "/veli-duyurular", label: "Duyurular", icon: "bell" },
  { href: "/veli-belgeler", label: "Kurallar ve Belgeler", icon: "document" },
  { href: "/veli-hesabim", label: "Hesabım ve Şifrem", icon: "key" },
  { href: "/yapay-zeka", label: "SprintOS Rehberi", icon: "assistant" },
  { href: "/portal-rehberi", label: "Kullanım Rehberi", icon: "book" },
  { href: "/veli-talepleri", label: "Talepler ve Yanıtlar", icon: "request" },
];

function portalHref(href: string, selectedId?: string) {
  return selectedId ? `${href}?child=${encodeURIComponent(selectedId)}` : href;
}

export function GuardianHeader({ view, name, students, selectedId, issues = [], previewGuardian }: { view?:string; name: string; students: GuardianStudent[]; selectedId?: string; issues?: string[]; previewGuardian?:string }) {
  const pathname = usePathname();
  const child = students.find(student=>student.id===selectedId);
  const [menuOpen,setMenuOpen]=useState(false);
  const href=(path:string,child?:string)=>{const params=new URLSearchParams();if(child)params.set("child",child);if(previewGuardian)params.set("previewGuardian",previewGuardian);return path+(params.size?`${path.includes("?")?"&":"?"}${params}`:"");};
  const active=view==="takvim"||view==="telafi"?1:view?4:pathname==="/veli-paneli"?0:pathname==="/veli-devam"?1:pathname==="/veli-odemeler"?2:pathname==="/veli-mesajlar"?3:4;
  const tabs = [navItems[0],navItems[1],navItems[3],navItems[4]];
  return <>
    {previewGuardian?<div className="guardianPreviewBanner"><strong>Yönetici Önizlemesi · Velinin gördüğü güncel ekran</strong><span>Bu görünümde veli adına onay veya okundu işlemi yapılmaz.</span><Link href={`/veliler/${previewGuardian}`}>Veli Dosyasına Dön</Link><Link href="/veliler/icerik">Portal İçeriklerini Yönet</Link></div>:null}
    <header className="guardianTop sprintPortalBar" data-empty={!selectedId}>
      {pathname==="/veli-paneli"&&!view?
        <Link className="portalStart" aria-label="Hesabım" href={href("/veli-hesabim",selectedId)}>{name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("").toLocaleUpperCase("tr-TR")}</Link>:
        <Link className="portalStart" aria-label="Ana sayfaya dön" href={href("/veli-paneli",selectedId)}><UiIcon name="arrowLeft" size={22}/></Link>}
      <Link prefetch={false} href={href("/veli-paneli", selectedId)} className="guardianBrand" aria-label="Sprint Yüzme Okulu portal ana sayfası">
        <span className="guardianBrandMark guardianPortalMark"><img src="/sprint-logo.png?v=6" width={44} height={44} alt="" /></span>
        <span><strong>SPRİNT</strong><small>Yüzme Okulu Portalı</small></span>
      </Link>
      <div className="guardianTopRight">
        <GuardianAutoRefresh /><Link className="vAvatar" aria-label="Hesabım" href={href("/veli-hesabim",selectedId)}>{name.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join("").toLocaleUpperCase("tr-TR")}</Link>
        {!previewGuardian&&view!=="bildirim"?<GuardianNotifications/>:null}
        <span className="guardianWelcome">Hoş geldiniz, <b>{name}</b></span>
        <span className="guardianLive"><i/> Veli / Kursiyer</span>
        <a className="guardianLogout" href={previewGuardian?`/veliler/${previewGuardian}`:"/auth/signout"} aria-label={previewGuardian?"Yönetici dosyasına dön":"Çıkış yap"}><GuardianIcon name="logout" size={17}/><span>{previewGuardian?"Yöneticiye Dön":"Çıkış"}</span></a>
      </div>
    </header>
    <nav className="sprintDock" aria-label="Hızlı menü">
      {tabs.map((item,index)=><Link key={item.href} prefetch={false} aria-current={active===index?"page":undefined} onClick={()=>setMenuOpen(false)} href={index===1?href("/veli-paneli?view=takvim",selectedId):href(item.href,selectedId)}><GuardianIcon name={item.icon}/>{["Ana sayfa","Takvim","Ödeme","Mesajlar"][index]}</Link>)}
      <Link aria-current={active===4?"page":undefined} href={href("/veli-paneli?view=menu",selectedId)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 5H21M3 12H21M3 19H21"/></svg>Menü</Link>
    </nav>
    <div className="guardianNavWrap" data-multiple={students.length>1}>
      <div className="guardianBreadcrumb">{pathname !== "/veli-paneli" || view ? <Link href={href("/veli-paneli",selectedId)} aria-label="Seçili kursiyerin genel bakışına dön"><UiIcon name="arrowLeft" size={16}/> Geri</Link> : <span>Veli / Kursiyer Portalı</span>}{child && <span className="portalStudentName">{child.first_name} {child.last_name} {pathname!=="/veli-paneli" && <span className="sprintAge">{sprintAgeLabel(child.birth_date)}</span>}</span>}</div>
      {issues.length ? <div className="guardianDataNotice" role="alert">{issues.map(issue=><p key={issue}>{issue}</p>)}</div> : null}
      <button type="button" className="guardianMenuToggle" aria-expanded={menuOpen} aria-controls="guardian-navigation" onClick={()=>setMenuOpen(!menuOpen)}><span><GuardianIcon name={navItems.find(i=>i.href===pathname)?.icon||'home'}/>{navItems.find(i=>i.href===pathname)?.label||'Portal Menüsü'}</span><span>{menuOpen?'Kapat':'Tüm Menü'}<UiIcon name={menuOpen?'chevronUp':'chevronDown'} size={16}/></span></button>
      <nav id="guardian-navigation" className={`guardianNav ${menuOpen?'isOpen':''}`} aria-label="Portal menüsü">
        {navItems.map((item) => <Link key={item.href} onClick={()=>setMenuOpen(false)} aria-current={pathname === item.href ? "page" : undefined} href={item.href==="/portal-rehberi"?href("/portal-rehberi?from=portal", selectedId):href(item.href, selectedId)}><GuardianIcon name={item.icon} size={18}/><span>{item.label}</span></Link>)}
      </nav>
      {students.length > 1 ? <div className="childSwitch"><span>Öğrenci:</span>{students.map((student) => <Link prefetch={false} key={student.id} aria-current={student.id === selectedId ? "true" : undefined} className={student.id === selectedId ? "active" : ""} href={href(view?pathname+"?view="+encodeURIComponent(view):pathname, student.id)}>{student.first_name} {student.last_name} · {sprintAgeLabel(student.birth_date)}</Link>)}</div> : null}
    </div>
  </>;
}

export function EmptyGuardian({ title, text }: { title: string; text: string }) {
  return <section className="guardianEmpty"><span className="guardianEmptyIcon"><GuardianIcon name="swimmer" size={34}/></span><h2>{title}</h2><p>{text}</p></section>;
}

export function StatusPill({ children, tone = "blue" }: { children: ReactNode; tone?: string }) {
  return <span className={`guardianPill ${tone}`}>{children}</span>;
}

