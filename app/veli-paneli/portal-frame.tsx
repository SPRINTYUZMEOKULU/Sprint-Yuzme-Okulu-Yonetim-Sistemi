import Link from "next/link";
import {GuardianIcon} from "./guardian-ui";
import "./portal-frame.css";

export default function PortalFrame({context,children}:{context:string;children:React.ReactNode}){
 const url=(path:string)=>path+(context?(path.includes("?")?"&":"?")+context:"");
 const links=[["/veli-paneli","Ana sayfa","home"],["/veli-paneli?view=takvim","Takvim","calendar"],["/veli-odemeler","Ödeme","wallet"],["/veli-mesajlar","Mesajlar","message"],["/veli-paneli?view=menu","Menü","book"]] as const;
 return <div className="spFrame">
  <header><Link aria-label="Panele dön" href={url("/veli-paneli")}>←</Link>
  <Link href={url("/veli-paneli")}><img src="/sprint-logo.png?v=6" alt="Sprint Yüzme Okulu" width="76" height="76"/></Link>
  <Link aria-label="Bildirimler" href={url("/veli-paneli?view=bildirim")}><GuardianIcon name="bell"/></Link></header>
  {children}
  <nav aria-label="Hızlı menü">{links.map(([path,title,icon])=><Link key={path} prefetch={false} href={url(path)}><GuardianIcon name={icon}/>{title}</Link>)}</nav>
 </div>
}
