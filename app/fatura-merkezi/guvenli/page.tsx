import ClearPeriod from "./clear";
import {requireProfile} from "@/lib/auth/profile";
import Link from "next/link";
import {paymentForms,matchesForm} from "./data";
import "../style.css";
export const dynamic="force-dynamic";
export default async function Forms({searchParams}:{searchParams:Promise<{durum?:string}>}) {
  const filter=(await searchParams).durum||"";
  const profile=await requireProfile(["owner","admin","accounting"]);
  const rows=await paymentForms();
  const complete=rows.filter(r=>r.complete).length;
  return <main className="invoice-center"><header><img src="/sprint-logo.png" width="72" alt="Sprint Yüzme Okulu"/><h1>Güvenli Ödeme Bilgileri</h1></header>
  <nav className="invoice-tabs"><Link href="/fatura-merkezi">Fatura Merkezi</Link><Link href="/fatura-merkezi/banka">Tahsilat Eşleştirme</Link><Link href="/odeme-bilgileri/belgeler">Makbuzlar</Link></nav>
  <section className="invoice-grid">{[["","Tüm talepler",rows.length],["eksik","Bilgisi eksik",rows.length-complete],["tam","Tamamlandı",complete]].map(([value,label,count])=><div key={value}><Link href={"?durum="+value}>{label} · {count}</Link></div>)}</section>
  <nav className="invoice-tabs"><a href={"/fatura-merkezi/guvenli/excel?durum="+encodeURIComponent(filter)}>Filtrelenenleri Excel’e aktar</a><a href="/fatura-merkezi/guvenli/excel">Tümünü Excel’e aktar</a><Link href="/odeme-bilgileri">Kursiyere güvenli bağlantı gönder</Link></nav>
  {["owner","admin"].includes(profile.role) && <ClearPeriod/>}
  {!rows.length && <p>Bu dönemde henüz güvenli ödeme talebi yok.</p>}
  {rows.filter(r=>matchesForm(r.complete,filter)).map(r=><section key={r.id}><h3>{r.name}</h3><p>{r.recipient_name} · {r.complete?"Tamamlandı":"Bilgisi eksik"}</p><nav className="invoice-tabs"><Link href={"/odeme-bilgileri?studentId="+r.student_id}>Güvenli ödeme bağlantısı gönder</Link><Link href={"/odeme-bilgileri/belgeler?requestId="+r.id}>Talebi incele</Link></nav></section>)}</main>;
}
