import type { ReactNode } from "react";
import { Icons } from "../../components/dashboard-icons";
import "./student-identity.css";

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
    && days.toLocaleLowerCase("tr-TR").replace(/pazartesi|salı|çarşamba|perşembe|cuma(?:rtesi)?|pazar|\bve\b|[\s•,·–-]/gu,"")==="";
  const initials=(firstName?.[0]||"")+(lastName?.[0]||"");
  const metadata=[number,age!=null ? age+" yaş" : "Yaş bilgisi yok"].filter(Boolean);
  return <header className="studentHero" data-identity="">
    <div className="identityTop">
      <div className="identityAvatar" aria-hidden="true">{initials.toLocaleUpperCase("tr-TR")}</div>
      <div className="identityName">
        <h1>{firstName} {lastName}</h1>
        <div className="dfMeta">{metadata.join(" · ")}</div>
        <div className="dfBranch">{branch||"Şube atanmadı"}</div>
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
  </header>
}
