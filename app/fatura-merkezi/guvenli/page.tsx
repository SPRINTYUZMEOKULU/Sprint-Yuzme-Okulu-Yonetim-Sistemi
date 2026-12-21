import { documentAdmin } from "@/lib/payments/document-admin";
import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import Link from "next/link";
import RequestSelection from "./request-selection";
import ClearPeriod from "./clear";
import { requireProfile } from "@/lib/auth/profile";
import { paymentForms, matchesForm, matchesContact } from "./data";
import "./forms.css";

export const dynamic = "force-dynamic";

export default async function Forms({searchParams}:{searchParams:Promise<{arsiv?:string;durum?:string;q?:string;sube?:string}>}) {
  const {durum: filter = "", q = "", sube = ""} = await searchParams;
  const profile = await requireProfile(["owner","admin","accounting"]);
  const archive=(await searchParams).arsiv==="1";
  const rows = await paymentForms(archive);
  const unlinked: {id:string;student:string;name:string;amount:number;date:string}[] = [];
  if(!archive && profile.organization_id && !q && !sube && !filter){
    const db=documentAdmin();
    const period=await db.from("secure_payment_periods").select("visible_from").eq("organization_id",profile.organization_id).maybeSingle();
    if(period.error) throw new Error("Dönem bilgisi yüklenemedi.");
    const payments=await db.from("student_payments").select("id,student_id,amount,received_at,students(first_name,last_name)")
      .eq("organization_id",profile.organization_id).eq("payment_method","bank_transfer").eq("payment_status","received")
      .gte("received_at",period.data?.visible_from || new Date(Date.now()-30*86400000).toISOString())
      .order("received_at",{ascending:false}).limit(100);
    if(payments.error) throw new Error("Tahsilatlar yüklenemedi.");
    const linked=new Set(rows.map(row=>row.payment_id));
    for(const p of payments.data) if(!linked.has(p.id)){
      const person=Array.isArray(p.students)?p.students[0]:p.students;
      unlinked.push({id:p.id,student:p.student_id,name:[person?.first_name,person?.last_name].filter(Boolean).join(" "),amount:Number(p.amount),date:p.received_at});
    }
  }
  const branches = new Map(rows.filter(r=>r.branchId && r.branch).map(r=>[r.branchId,r.branch] as const));
  const scoped = rows.filter(r=>matchesContact(r,q,sube));
  const params = (durum: string) => new URLSearchParams({q,sube,durum,arsiv:archive?"1":"0"}).toString();
  const complete = scoped.filter(row => row.complete).length;
  const visible = scoped.filter(row => matchesForm(row.complete,filter));
  return <main className="sprint-forms">
    <header><img src="/sprint-logo.png" alt="Sprint Yüzme Okulu"/><h1>Fatura Merkezi</h1></header>
    <nav aria-label="Fatura Merkezi bölümleri"><Link aria-current="page" href="/fatura-merkezi/guvenli">Güvenli Ödeme Bilgileri</Link><Link href="/fatura-merkezi/banka">Tahsilat Eşleştirme</Link><Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Makbuzlar</Link></nav>
    <Link href={archive?"?arsiv=0":"?arsiv=1"}>{archive?"Güncel döneme dön":"Geçmiş talepleri göster"}</Link>
    <div className="form-counts">{[["","Tümü",scoped.length],["eksik","Bilgisi eksik",scoped.length-complete],["tam","Tamamlandı",complete]].map(([value,label,count])=><Link key={value} aria-current={filter===value?"page":undefined} href={"?"+params(String(value))}>{label}<strong>{count}</strong></Link>)}</div>
    <form className="form-search" action="/fatura-merkezi/guvenli">
      <input type="hidden" name="arsiv" value={archive?"1":"0"}/><input type="hidden" name="durum" value={filter}/>
      <input type="search" aria-label="Kursiyer veya veli ara" placeholder="Kursiyer veya veli ara" name="q" defaultValue={q}/>
      <select name="sube" aria-label="Şube" defaultValue={sube}><option value="">Tüm şubeler</option>{Array.from(branches).sort((a,b)=>a[1].localeCompare(b[1],"tr")).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select>
      <button type="submit">Ara</button>{(q || sube) && <Link href={"?durum="+encodeURIComponent(filter)}>Aramayı sıfırla</Link>}
    </form>
    <div className="form-tools"><Link className="form-send" href="/ogrenciler">Bağlantı için kursiyer seç</Link>{!archive && <details><summary>Excel’e aktar</summary><a href={"/fatura-merkezi/guvenli/excel?"+params(filter)}>Filtrelenen kayıtlar</a><a href="/fatura-merkezi/guvenli/excel">Tüm kayıtlar</a></details>}{!archive && ["owner","admin"].includes(profile.role) && <ClearPeriod/>}</div>
    <section><h2>Güvenli ödeme talepleri</h2>{!visible.length && <p>{q || sube || filter ? "Bu filtrelere uygun talep bulunamadı." : "Bu listede güncel talep bulunmuyor."}</p>}
    <RequestSelection key={params(filter)} rows={visible.map(row=>({id:row.id, studentId:row.student_id, name:row.name}))}>{visible.map(row=><article key={row.id}><div><strong>{row.name}</strong>
    <small>{new Date(row.created_at).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"})} · {row.document_status==="created" || row.document_number ? "Belge kayıtlı" : row.payment_id ? "Ödeme alındı" : "Ödeme eşleşmedi"}</small>
    <small>{row.complete?"Form tamamlandı":Date.parse(row.expires_at)<=Date.now()?"Süre doldu":row.form_opened_at?"Form açıldı":"Açılış kaydı yok"}</small>{row.guardian && <small>Veli · {row.guardian}</small>}{row.branch && <small>{row.branch}</small>}</div><span className={row.complete ? "form-state complete" : "form-state missing"}>{row.complete?"Tamamlandı":"Bilgisi eksik"}</span><Link href={"/odeme-bilgileri/belgeler?requestId="+row.id}>Talebi incele</Link>{!archive && !row.complete && ["waiting_customer","payment_received"].includes(row.status) && Date.parse(row.expires_at)>Date.now() && row.document_status==="not_created" && <Link href={"/odeme-bilgileri?studentId="+row.student_id+"&requestId="+row.id}>{row.payment_id?"Belge bilgisi iste":"Bağlantı hazırla"}</Link>}<RecipientInfo fields={recipientFields(row)}/></article>)}</RequestSelection></section>
    {unlinked.length>0 && <section><h2>Forma bağlanmamış havale / EFT · {unlinked.length}</h2>
      <p>Dönemin son 100 tahsilatı kontrol edilir. Ödeme alınmıştır. Yeni ödeme istemeyin. Önce mevcut formu ve İşNet kaydını kontrol edin.</p>
      {unlinked.map(p=><article key={p.id}><strong>{p.name}</strong><span>{new Date(p.date).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"})} · {p.amount.toLocaleString("tr-TR")} TL</span><Link href={"/odeme-bilgileri/belgeler?studentId="+p.student}>Eşleşmeyi incele</Link></article>)}</section>}
    <footer><Link href="/fatura-merkezi?tab=overview">Genel bakış</Link> · <Link href="/fatura-merkezi?tab=issued">Gönderilen belgeler</Link></footer>
  </main>;
}
