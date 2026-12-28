import Link from "next/link";
import type { ReactNode } from "react";
import { Icons } from "../../components/dashboard-icons";
import "./student-identity.css";

const shortcuts = [
  ["/","Ana Panel",Icons.dashboard],
  ["/on-kayitlar","Ön Kayıtlar",Icons.note],
  ["/gruplar","Gruplar",Icons.group],
  ["/yoklama","Yoklama",Icons.approval],
  ["/odemeler","Ödemeler",Icons.wallet],
  ["/kayit-yenilemeleri","Yenilemeler",Icons.calendar],
  ["/onay-merkezi","Onay Merkezi",Icons.check],
] as const;

type Props = {
  firstName:string; lastName:string; number?:string|null; age?:number|null;
  status:ReactNode; active:boolean; level?:string|null; changeLevel:ReactNode;
  branch?:string|null; group:string; days:string;
};

export default function StudentIdentity({ firstName,lastName,number,age,status,active,level,changeLevel,branch,group,days }:Props){
  const program=(branch && group.startsWith(branch) ? group.slice(branch.length).replace(/^[ ·–-]+/,"") : group) || group;
  const normalizedDays=(value:string)=>
    (value.toLocaleLowerCase("tr-TR").match(/pazartesi|salı|çarşamba|perşembe|cuma(?:rtesi)?|pazar/gu)||[]).sort().join(",");
  const sameDays=Boolean(normalizedDays(days)) && normalizedDays(days)===normalizedDays(program)
    && days.replace(/pazartesi|salı|çarşamba|perşembe|cuma(?:rtesi)?|pazar|[ •]/giu,"")==="";
  const initials=(firstName?.[0]||"")+(lastName?.[0]||"");
  const metadata=[number,age!=null ? age+" yaş" : "Yaş bilgisi yok"].filter(Boolean);
  return <header className="studentHero" data-identity="">
    <div className="identityTop">
      <div className="identityAvatar" aria-hidden="true">{initials.toLocaleUpperCase("tr-TR")}</div>
      <div className="identityName">
        <h1>{firstName} {lastName}</h1>
        <div>{metadata.join(" · ")}</div>
      </div>
      <div className="identityStatus" data-active={active}>{status}</div>
    </div>
    <div className="identitySchedule">
      <div><Icons.branch/><span>{branch||"Şube atanmadı"}</span></div>
      <div><Icons.clock/><span>{program||"Grup atanmadı"}</span></div>
      {days && days!=="—" && !sameDays && <div><Icons.calendar/><span>Katılım · {days}</span></div>}
    </div>
    <div className="identityLevel" id="scLevel">
      <div><small>YÜZME SEVİYESİ</small><strong>{level?.trim()||"Atanmadı"}</strong></div>
      {changeLevel}
    </div>
    <div className="identityFooter">
      <Link href="/ogrenciler"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>Öğrenciler</Link>
      <details>
        <summary>Kısayollar <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
        <nav aria-label="SprintOS hızlı modül bağlantıları">
          {shortcuts.map(([href,label,Icon])=><Link href={href} key={href} prefetch={false}><Icon/>{label}</Link>)}
        </nav>
      </details>
    </div>
  </header>
}
