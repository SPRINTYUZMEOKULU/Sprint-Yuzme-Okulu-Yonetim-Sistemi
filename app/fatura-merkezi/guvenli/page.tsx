import { preparePaidRequest } from "./paid-request";
import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import Link from "next/link";
import RequestSelection from "./request-selection";
import ClearPeriod from "./clear";
import { requireProfile } from "@/lib/auth/profile";
import { paymentGaps, paymentForms, matchesForm, matchesContact } from "./data";
import "./forms.css";

export const dynamic = "force-dynamic";

export default async function Forms({searchParams}:{searchParams:Promise<{kontrol?:string;arsiv?:string;durum?:string;q?:string;sube?:string}>}) {
  const {durum: filter = "", q = "", sube = ""} = await searchParams;
  const profile = await requireProfile(["owner","admin","accounting"]);
  const archive=(await searchParams).arsiv==="1";
  const rows = await paymentForms(archive);
  const gaps = archive ? [] : await paymentGaps(rows);
  const branches = new Map([...rows,...gaps].filter(r=>r.branchId && r.branch).map(r=>[r.branchId,r.branch] as const));
  const matching=gaps.filter(g=>matchesContact(g,q,sube));
  const unlinked=filter==="tam"?[]:matching;
  const scoped = rows.filter(r=>matchesContact(r,q,sube));
  const params = (durum: string) => new URLSearchParams({q,sube,durum,arsiv:archive?"1":"0"}).toString();
  const complete = scoped.filter(row => row.complete).length;
  const visible = scoped.filter(row => matchesForm(row.complete,filter));
  return <main className="sprint-forms">
    <header><img src="/sprint-logo.png" alt="Sprint Yüzme Okulu"/><h1>Fatura Merkezi</h1></header>
    <nav aria-label="Fatura Merkezi bölümleri"><Link aria-current="page" href="/fatura-merkezi/guvenli">Güvenli Ödeme Bilgileri</Link><Link href="/fatura-merkezi/banka">Tahsilat Eşleştirme</Link><Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Makbuzlar</Link></nav>
    <Link href={"?"+new URLSearchParams({arsiv:archive?"0":"1",q,sube,durum:filter})}>{archive?"Güncel döneme dön":"Geçmiş talepleri göster"}</Link>
    <div className="form-counts">{[["","Tümü",scoped.length+matching.length],["eksik","Bilgisi eksik",scoped.length+matching.length-complete],["tam","Tamamlandı",complete]].map(([value,label,count])=><Link key={value} aria-current={filter===value?"page":undefined} href={"?"+params(String(value))}>{label}<strong>{count}</strong></Link>)}</div>
    <form className="form-search" action="/fatura-merkezi/guvenli">
      <input type="hidden" name="arsiv" value={archive?"1":"0"}/><input type="hidden" name="durum" value={filter}/>
      <input type="search" aria-label="Kursiyer veya veli ara" placeholder="Kursiyer veya veli ara" name="q" defaultValue={q}/>
      <select name="sube" aria-label="Şube" defaultValue={sube}><option value="">Tüm şubeler</option>{Array.from(branches).sort((a,b)=>a[1].localeCompare(b[1],"tr")).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <button type="submit">Ara</button>{(q || sube) && <Link href={"?arsiv="+(archive?"1":"0")+"&durum="+encodeURIComponent(filter)}>Aramayı sıfırla</Link>}
    </form>
    <div className="form-tools"><Link className="form-send" href="/ogrenciler">Bağlantı için kursiyer seç</Link>{!archive && <details><summary>Excel’e aktar</summary><a href={"/fatura-merkezi/guvenli/excel?"+params(filter)}>Filtrelenen kayıtlar</a><a href="/fatura-merkezi/guvenli/excel">Tüm kayıtlar</a></details>}{!archive && ["owner","admin"].includes(profile.role) && <ClearPeriod/>}</div>
    {(await searchParams).kontrol==="1" && <p role="alert">Yeni form açılmadı. Mevcut talebi ve tahsilat durumunu kontrol edin.</p>}
    <section hidden={!visible.length && !!unlinked.length}><h2>Güvenli ödeme talepleri</h2>{!visible.length && <p>{q || sube || filter ? "Bu filtrelere uygun talep bulunamadı." : "Bu listede güncel talep bulunmuyor."}</p>}
    <RequestSelection key={params(filter)} rows={visible.map(row=>({id:row.id, studentId:row.student_id, name:row.name}))}>{visible.map(row=><article key={row.id}><div><strong>{row.name}</strong>
    <small>{new Date(row.created_at).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"})} · {row.expected_amount!=null && <>{Number(row.expected_amount).toLocaleString("tr-TR")} TL · </>}{row.payment_method==="eft"?"EFT":"Havale"} · {row.document_status==="created" || row.document_number ? "Belge kayıtlı" : row.payment_id ? "Ödeme alındı" : "Ödeme eşleşmedi"}</small>
    <small>{row.complete?"Form tamamlandı":Date.parse(row.expires_at)<=Date.now()?"Süre doldu":row.form_opened_at?"Form açıldı":"Açılış kaydı yok"}</small>{row.guardian && <small>Veli · {row.guardian}</small>}{row.branch && <small>{row.branch}</small>}</div><span className={row.complete ? "form-state complete" : "form-state missing"}>{row.complete?"Tamamlandı":"Bilgisi eksik"}</span><Link href={"/odeme-bilgileri/belgeler?requestId="+row.id}>Talebi incele</Link>{!archive && !row.complete && ["waiting_customer","payment_received"].includes(row.status) && Date.parse(row.expires_at)>Date.now() && row.document_status==="not_created" && <Link href={"/odeme-bilgileri?studentId="+row.student_id+"&requestId="+row.id}>{row.payment_id?"Belge bilgisi iste":"Bağlantı hazırla"}</Link>}<RecipientInfo fields={recipientFields(row)}/></article>)}</RequestSelection></section>
    {unlinked.length>0 && <section><h2>Formu bulunmayan işlemler · {unlinked.length}</h2>
      {unlinked.map(p=><article key={p.id}><div><strong>{p.name}</strong>
        <small>{p.guardian && "Veli · "+p.guardian} {p.branch}</small>
        <small>{new Date(p.date).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"})} · {p.amount===null?"IBAN mesaj kaydı":(p.method==="eft"?"EFT":"Havale")+" · "+p.amount.toLocaleString("tr-TR")+" TL · Ödeme alındı"}</small>
        <small>{p.amount===null?"Teslimat doğrulanmadı.":p.iban?"IBAN mesaj kaydı var. Tekrar ödeme istemeyin.":"Tekrar ödeme istemeyin."}</small></div>
        <span className="form-state missing">{p.hasForm?"Eşleştirme gerekli":"Form yok"}</span>
        {p.amount===null?<Link href={"/odeme-bilgileri?studentId="+p.student}>Güvenli bağlantı hazırla</Link>:<>
          <Link href={"/odeme-bilgileri/belgeler?studentId="+p.student}>Eşleşmeyi incele</Link>
          {!p.hasForm && ["owner","admin"].includes(profile.role) && <form action={preparePaidRequest}>
            <input type="hidden" name="paymentId" value={p.id}/><input type="hidden" name="studentId" value={p.student}/>
            <button className="paid-request" type="submit">Belge formu oluştur</button></form>}</>}
      </article>)}</section>}
    <footer><Link href="/fatura-merkezi?tab=overview">Genel bakış</Link> · <Link href="/fatura-merkezi?tab=issued">Gönderilen belgeler</Link></footer>
  </main>;
}
