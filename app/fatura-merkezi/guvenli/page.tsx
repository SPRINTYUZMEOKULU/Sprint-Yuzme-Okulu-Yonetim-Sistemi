import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import Link from "next/link";
import RequestSelection from "./request-selection";
import ClearPeriod from "./clear";
import { requireProfile } from "@/lib/auth/profile";
import { paymentForms, matchesForm, matchesContact } from "./data";
import "./forms.css";

export const dynamic = "force-dynamic";

export default async function Forms({searchParams}:{searchParams:Promise<{durum?:string;q?:string;sube?:string}>}) {
  const {durum: filter = "", q = "", sube = ""} = await searchParams;
  const profile = await requireProfile(["owner","admin","accounting"]);
  const rows = await paymentForms();
  const branches = new Map(rows.filter(r=>r.branchId && r.branch).map(r=>[r.branchId,r.branch] as const));
  const scoped = rows.filter(r=>matchesContact(r,q,sube));
  const params = (durum: string) => new URLSearchParams({q,sube,durum}).toString();
  const complete = scoped.filter(row => row.complete).length;
  const visible = scoped.filter(row => matchesForm(row.complete,filter));
  return <main className="sprint-forms">
    <header><img src="/sprint-logo.png" alt="Sprint Yüzme Okulu"/><h1>Fatura Merkezi</h1></header>
    <nav aria-label="Fatura Merkezi bölümleri"><Link aria-current="page" href="/fatura-merkezi/guvenli">Güvenli Ödeme Bilgileri</Link><Link href="/fatura-merkezi/banka">Tahsilat Eşleştirme</Link><Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Makbuzlar</Link></nav>
    <div className="form-counts">{[["","Tümü",scoped.length],["eksik","Bilgisi eksik",scoped.length-complete],["tam","Tamamlandı",complete]].map(([value,label,count])=><Link key={value} aria-current={filter===value?"page":undefined} href={"?"+params(String(value))}>{label}<strong>{count}</strong></Link>)}</div>
    <form className="form-search" action="/fatura-merkezi/guvenli">
      <input type="hidden" name="durum" value={filter}/>
      <input type="search" aria-label="Kursiyer veya veli ara" placeholder="Kursiyer veya veli ara" name="q" defaultValue={q}/>
      <select name="sube" aria-label="Şube" defaultValue={sube}><option value="">Tüm şubeler</option>{Array.from(branches).sort((a,b)=>a[1].localeCompare(b[1],"tr")).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <button type="submit">Ara</button>{(q || sube) && <Link href={"?durum="+encodeURIComponent(filter)}>Aramayı sıfırla</Link>}
    </form>
    <div className="form-tools"><Link className="form-send" href="/ogrenciler">Bağlantı için kursiyer seç</Link><details><summary>Excel’e aktar</summary><a href={"/fatura-merkezi/guvenli/excel?"+params(filter)}>Filtrelenen kayıtlar</a><a href="/fatura-merkezi/guvenli/excel">Tüm kayıtlar</a></details>{["owner","admin"].includes(profile.role) && <ClearPeriod/>}</div>
    <section><h2>Güvenli ödeme talepleri</h2>{!visible.length && <p>{q || sube || filter ? "Bu filtrelere uygun talep bulunamadı." : "Bu listede güncel talep bulunmuyor."}</p>}
    <RequestSelection key={params(filter)} rows={visible.map(row=>({id:row.id, studentId:row.student_id, name:row.name}))}>{visible.map(row=><article key={row.id}><div><strong>{row.name}</strong>{row.guardian && <small>Veli · {row.guardian}</small>}{row.branch && <small>{row.branch}</small>}</div><span className={row.complete ? "form-state complete" : "form-state missing"}>{row.complete?"Tamamlandı":"Bilgisi eksik"}</span><Link href={"/odeme-bilgileri/belgeler?requestId="+row.id}>Talebi incele</Link><Link href={"/odeme-bilgileri?studentId="+row.student_id}>Bağlantı gönder</Link><RecipientInfo fields={recipientFields(row)}/></article>)}</RequestSelection></section>
    <footer><Link href="/fatura-merkezi?tab=overview">Genel bakış</Link> · <Link href="/fatura-merkezi?tab=issued">Gönderilen belgeler</Link></footer>
  </main>;
}
