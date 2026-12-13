import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import Link from "next/link";
import ClearPeriod from "./clear";
import { requireProfile } from "@/lib/auth/profile";
import { paymentForms, matchesForm } from "./data";
import "./forms.css";

export const dynamic = "force-dynamic";

export default async function Forms({searchParams}:{searchParams:Promise<{durum?:string}>}) {
  const filter = (await searchParams).durum || "";
  const profile = await requireProfile(["owner","admin","accounting"]);
  const rows = await paymentForms();
  const complete = rows.filter(row => row.complete).length;
  const visible = rows.filter(row => matchesForm(row.complete,filter));
  return <main className="sprint-forms">
    <header><img src="/sprint-logo.png" alt="Sprint Yüzme Okulu"/><h1>Fatura Merkezi</h1></header>
    <nav aria-label="Fatura Merkezi bölümleri"><Link aria-current="page" href="/fatura-merkezi/guvenli">Güvenli Ödeme Bilgileri</Link><Link href="/fatura-merkezi/banka">Tahsilat Eşleştirme</Link><Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Makbuzlar</Link></nav>
    <div className="form-counts">{[["","Tümü",rows.length],["eksik","Bilgisi eksik",rows.length-complete],["tam","Tamamlandı",complete]].map(([value,label,count])=><Link key={value} aria-current={filter===value?"page":undefined} href={"?durum="+value}>{label}<strong>{count}</strong></Link>)}</div>
    <div className="form-tools"><Link className="form-send" href="/odeme-bilgileri">Güvenli ödeme bağlantısı gönder</Link><details><summary>Excel’e aktar</summary><a href={"/fatura-merkezi/guvenli/excel?durum="+encodeURIComponent(filter)}>Filtrelenen kayıtlar</a><a href="/fatura-merkezi/guvenli/excel">Tüm kayıtlar</a></details>{["owner","admin"].includes(profile.role) && <ClearPeriod/>}</div>
    <section><h2>Güvenli ödeme talepleri</h2>{!visible.length && <p>Bu listede güncel talep bulunmuyor.</p>}
    {visible.map(row=><article key={row.id}><div><strong>{row.name}</strong><small>{row.recipient_name}</small></div><span>{row.complete?"Tamamlandı":"Bilgisi eksik"}</span><Link href={"/odeme-bilgileri/belgeler?requestId="+row.id}>Talebi incele</Link><Link href={"/odeme-bilgileri?studentId="+row.student_id}>Bağlantı gönder</Link><RecipientInfo fields={recipientFields(row)}/></article>)}</section>
    <footer><Link href="/fatura-merkezi?tab=overview">Genel bakış</Link> · <Link href="/fatura-merkezi?tab=issued">Gönderilen belgeler</Link></footer>
  </main>;
}
