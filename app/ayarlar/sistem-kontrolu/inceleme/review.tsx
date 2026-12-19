"use client";
import Link from "next/link";
import {useState} from "react";
export type Item={key:string;student:string;name:string;number:string;age:string;pool:string;active:boolean;kind:number;date?:string;flag?:boolean;pending?:boolean;adult?:boolean;late?:boolean;title:string;note:string;href?:string};
const labels=["Telafi","Eski onay","Veli erişimi","Paket ve dönem"];
const filters=[["Tüm kayıtlar","İptal ve yeni tarih","Aktif öğrenciler","Pasif öğrenciler","Dönem bitişinden sonra","Seans eksik","Planlı · Yoklama bekliyor"],["Tüm kayıtlar","Aktif öğrenciler","Pasif öğrenciler"],["Tüm kayıtlar","Başlangıç bekliyor","Başlangıç beklemiyor","Veli bağlantısı yok","Giriş hesabı yok","Yetişkin"],["Tüm kayıtlar"]];
export default function Review({items,from,to,report}:{items:Item[];from:string;to:string;report:string}){
 const [k,setK]=useState(0),[term,setTerm]=useState(""),[f,setF]=useState(0);
 const groups=labels.map((_,i)=>items.filter(r=>r.kind===i));
 const rows=groups[k].filter(r=>{
 const ok=!f||(k===0?[true,r.flag,r.active,!r.active,r.late,!r.href,r.pending][f]:k===1?f===1?r.active:!r.active:[true,r.flag,!r.flag,r.title===filters[k][f],r.title===filters[k][f],r.adult][f]);
 return ok&&[r.name,r.number,r.pool,r.title,r.note,r.date].join(" ").toLocaleLowerCase("tr-TR").includes(term.trim().toLocaleLowerCase("tr-TR"));
 }).sort((a,b)=>Number(!!b.pending)-Number(!!a.pending)||Number(!!b.flag)-Number(!!a.flag)||(b.date||"").localeCompare(a.date||"")||a.name.localeCompare(b.name,"tr"));
 const hints=[from+" – "+to+" · Seansla eşleşen yoklaması olmayan telafiler. İptal ve yeni tarih eşleşmelerini eğitmenle doğrulayın.","Tüm tarihler · Bağlı planı olmayan onaylar. Tarihler talep gününü gösterir.","Aktif öğrenciler · Yeni hesap açmadan önce veli kimliğini doğrulayın.","Aktif öğrenciler · Eksik plan tek başına borç göstermez."];
 return <main className="reviewOS"><header><Link href="/ayarlar/sistem-kontrolu">← Sistem kontrolü</Link><h1>İnceleme merkezi</h1><div>Bu ekran ders hakkını veya bakiyeyi değiştirmez.</div></header>
 <nav>{labels.map((l,i)=><button key={l} aria-pressed={i===k} onClick={()=>{setK(i);setTerm("");setF(0)}}><b>{groups[i].length}</b>{l}</button>)}</nav>
 <div className="tools"><input aria-label="Listede ara" type="search" placeholder="Ad, öğrenci no, şube veya tarih" value={term} onChange={e=>setTerm(e.target.value)}/><select aria-label="Durum" value={f} onChange={e=>setF(Number(e.target.value))}>{filters[k].map((l,i)=><option key={l} value={i}>{l}</option>)}</select></div>
 <h2 aria-live="polite">{labels[k]} · {rows.length} kayıt · {new Set(rows.map(r=>r.student).filter(Boolean)).size} öğrenci</h2>
 <p>{hints[k]}</p><Link prefetch={false} href={[report,"/telafi-yonetimi","/veliler/ogrenciden-olustur","/ogrenciler"][k]}>{["Telafi raporu ve PDF","Telafi yönetimi","Hesap hazırlama","Öğrenci merkezi"][k]} →</Link>
 {rows.map(r=><article key={k+"-"+r.key} className={k===0&&r.flag?"pair":""}><div><b>{r.name} {r.age}</b><small>{r.number} · {r.pool}</small></div><div><b>{r.title}</b><small>{r.note}</small></div><div>{r.student&&<Link prefetch={false} href={"/ogrenciler/"+r.student}>Öğrenci kartı</Link>}{r.href&&<Link prefetch={false} href={r.href}>Yoklama</Link>}</div></article>)}
 {!rows.length&&<p>Bu seçimde kayıt bulunamadı.</p>}
 <style>{`
 .reviewOS{max-width:1040px;margin:auto;padding:16px;color:#152e50;font:15px/1.5 system-ui;overflow-wrap:anywhere}
 .reviewOS *{box-sizing:border-box;min-width:0}
 .reviewOS header{background:linear-gradient(110deg,#102852,#105b97);border-left:5px solid #ff953a;border-radius:18px;color:white;padding:18px}
 .reviewOS h1{font-size:clamp(23px,4vw,33px);margin:4px 0;color:white}.reviewOS h2{font-size:19px}
 .reviewOS a{display:inline-flex;align-items:center;min-height:44px;padding:8px 10px;color:#125393;font-weight:650;background:#ebf4ff;border-radius:10px;text-decoration:none;margin:2px}
 .reviewOS header a{color:white;background:#ffffff17}
 .reviewOS nav,.reviewOS .tools{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin:14px 0}
 .reviewOS .tools{grid-template-columns:2fr 1fr}
 .reviewOS :is(input,select,button){width:100%;font:inherit;font-size:16px;border-radius:12px;background:white;border:1px solid #b4c7df;color:#17355a;padding:11px;text-align:left}
 .reviewOS button{cursor:pointer;font-weight:600}.reviewOS button b{display:block;font-size:25px}.reviewOS button[aria-pressed=true]{background:#125799;color:white}
 .reviewOS article{display:grid;gap:12px;grid-template-columns:1fr 1.2fr auto;align-items:center;background:white;padding:15px;margin:10px 0;border:1px solid #d9e5f0;border-radius:14px}
 .reviewOS .pair{background:#fff9eb;border-color:#ebcc83}.reviewOS small{display:block;font-size:14px;color:#47607d;margin-top:3px}
 @media(max-width:740px){.reviewOS{padding:10px}.reviewOS nav{grid-template-columns:1fr 1fr}.reviewOS article,.reviewOS .tools{grid-template-columns:1fr}}
 `}</style></main>
}