"use client";
import "./desk.css";
export default function Desk({active,change,planHref,locked=false}:{active:string;planHref?:string;change?:(key:string)=>void;locked?:boolean}){
 const entries=[["ozet","Özet"],["ogrenciler","Öğrenciler"],["planla","Planla"],["mesajlar","Mesajlar"],["gecmis","Geçmiş"]];
 return <div className="tfDesk"><div className="tfBrand"><a href="/"><img src="/sprint-logo.png" width={50} height={50} alt="Sprint Yüzme Okulu"/></a><b>Telafi Merkezi</b><a href="/operasyon-plani">Operasyon</a></div>
 <div className="tfTabs" role="navigation" aria-label="Telafi bölümleri">{entries.map(([key,label])=><a key={key} aria-current={active===key?"page":undefined} href={key==="planla"&&planHref?planHref:key==="gecmis"?"/ders-operasyonlari/gecmis":"/telafi-yonetimi#"+key} onClick={e=>{if(locked){e.preventDefault();return}if(change&&key!=="gecmis"&&!e.metaKey&&!e.ctrlKey){e.preventDefault();change(key)}}}>{label}</a>)}</div></div>
}