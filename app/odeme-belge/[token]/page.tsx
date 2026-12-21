import { canCompletePaidForm } from "@/lib/payments/paid-form";
import { createClient } from "@supabase/supabase-js";
import { notFound } from "next/navigation";
import CopyIban, { CopyAccountOwner } from "./copy-iban";
import CustomerDocumentForm from "./customer-document-form";
import { DocumentDetailsToggle } from "./document-details-toggle";
import "./style.css";
import { hasDocumentDetails, publicDocumentState } from "@/lib/payments/document-state";

export const metadata = {
  title: { absolute: "SPRİNT Yüzme Kursu · Güvenli Ödeme" },
  description: "SPRİNT Yüzme Kursu ödeme ve belge bilgileri formu.",
  openGraph: { siteName: "SPRİNT Yüzme Kursu", title: "SPRİNT Yüzme Kursu · Güvenli Ödeme", description: "Belge bilgilerinizi tamamlayın ve banka ödeme bilgilerine ulaşın." },
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const IBAN = "TR14 0001 5001 5800 7357 4815 06";

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function PaymentBackLink({ fromGuardianPortal }: { fromGuardianPortal: boolean }) {
  return (
    <nav className="payment-back-nav" aria-label="Sayfa gezinme">
      {fromGuardianPortal ? (
        <a href="/veli-odemeler#guvenli-odeme">← Ödemelere Dön</a>
      ) : (
        <a href="https://wa.me/905518968319" rel="noreferrer">← WhatsApp’a Dön</a>
      )}
    </nav>
  );
}

export default async function PaymentDocumentPage({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ kaynak?: string | string[] }>;
}) {
  const [{ token }, { kaynak }] = await Promise.all([params, searchParams]);
  const backLink = <PaymentBackLink fromGuardianPortal={kaynak === "veli"} />;
  const supabase = admin();
  const { data: req, error: requestError } = await supabase.from("payment_document_requests").select("organization_id,enrollment_id,student_id,payment_id,document_status,customer_completed_at,customer_consent_at,document_number,provider_document_id,expected_amount,status,expires_at,recipient_type,recipient_name,tax_identity_number,tax_office,address,city,district,postal_code,email,phone").eq("public_token", token).maybeSingle();
  if (requestError) {
    return <main className={kaynak==="veli"?"doc-page vBank":"doc-page"}><section className="doc-card">
      {backLink}
      <header className="payment-brand-header"><img src="/sprint-logo.png?v=6" alt="Sprint Yüzme Okulu" className="payment-brand-logo" width={120} height={120}/></header>
      <h1>Ödeme bilgileri yüklenemedi</h1>
      <p role="alert">Bağlantıyı şu anda doğrulayamıyoruz. Ödeme yaptıysanız tekrar göndermeyin.</p>
      <a href={`/odeme-belge/${encodeURIComponent(token)}${kaynak === "veli" ? "?kaynak=veli" : ""}`}>Yeniden dene</a>
    </section></main>;
  }
  if (!req) notFound();
  const phase = publicDocumentState(req.status, req.expires_at);
  let state = phase === "bank" && (req.payment_id || !hasDocumentDetails(req) || !req.city?.trim() || !req.district?.trim()) ? "review" : phase;
  if (["cancelled", "expired"].includes(state)) return <main className={kaynak==="veli"?"doc-page vBank":"doc-page"}><section className="doc-card">{backLink}<h1>İşlem başlatılamadı</h1><p>Bu bağlantı iptal edilmiş veya süresi dolmuş. Sprint Yüzme Okulu ile iletişime geçiniz.</p></section></main>;
  if (state==="bank" && req.enrollment_id) {
    const prior=await supabase.from("student_payments").select("id").eq("organization_id",req.organization_id)
      .eq("student_id",req.student_id).eq("enrollment_id",req.enrollment_id).eq("payment_status","received")
      .is("cancelled_at",null).is("payment_installment_id",null).gt("amount",0).limit(1);
    if(prior.error || prior.data.length) state="review";
  }
  const { data: student } = await supabase.from("students").select("first_name,last_name").eq("id", req.student_id).maybeSingle();


  return <main className={kaynak==="veli"?"doc-page vBank":"doc-page"}><section className="doc-card">
    {backLink}{kaynak==="veli"&&state==="review"?<><h1>İşlem durumu</h1><div className="reviewPool"><small>ÖDEME BİLDİRİMİ</small><h2>Onay bekleniyor</h2>Banka kaydı kontrol ediliyor.</div></>:<header className="payment-brand-header"><img src="/sprint-logo.png?v=6" alt="Sprint Yüzme Okulu orijinal logosu" className="payment-brand-logo" width={120} height={120}/><div className="payment-brand-copy"><p className="payment-brand-kicker">SPRİNT YÜZME KURSU</p><h2>Güvenli Ödeme ve Belge Bilgileri</h2><p>Kurumsal ödeme bilgilendirme sayfası</p></div></header>}
    <div className="summary"><span>Kursiyer</span><strong>{student ? `${student.first_name} ${student.last_name}` : "Kursiyer"}</strong>{req.expected_amount != null && <><span>{state === "received" || state === "document" || state === "review" ? "İşlem tutarı" : "Ödenecek Tutar"}</span><strong>{Number(req.expected_amount).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL</strong></>}</div>
    {canCompletePaidForm(req) ? <><h1>Belge bilgilerini tamamlayın</h1><p className="notice success">Ödemeniz alındı. Tekrar ödeme yapmayınız.</p><CustomerDocumentForm token={token} paid /></> : state === "received" || state === "document" ? <div className="notice success"><b>{state === "document" ? "Belgeniz oluşturuldu." : "Ödeme kaydınız eşleştirildi; belge işleminiz kontrol ediliyor."}</b><p>Bu işlem için tekrar ödeme yapmayınız.</p></div> : state === "review" ? <div className="notice"><strong>{kaynak==="veli"?"Tekrar ödeme yapmayın":"Onay bekleniyor"}</strong><p>{kaynak==="veli"?"Onaylanan işlemi ödeme geçmişinde görebilirsiniz.":"Ödemeniz kontrol ediliyor. Tekrar ödeme yapmayın."} Destek için SPRİNT Yüzme Okulu ile iletişime geçin.</p></div> : state === "bank" ? <><DocumentDetailsToggle token={token} details={{recipient_type:req.recipient_type,recipient_name:req.recipient_name,tax_identity_number:req.tax_identity_number ? "••••" + String(req.tax_identity_number).slice(-2) : null,tax_office:req.tax_office,address:req.address,city:req.city,district:req.district,postal_code:req.postal_code,email:req.email ? "••••" + String(req.email).slice(-2) : null,phone:req.phone ? "••••" + String(req.phone).slice(-2) : null}} /><div className="notice success"><b>Belge bilgileriniz kaydedildi ✓</b><br/>Şimdi aşağıdaki banka bilgileriyle ödemenizi gerçekleştirebilirsiniz.</div><section className="bank-box"><span>BANKA</span><strong>VakıfBank</strong><span>IBAN</span><CopyIban iban={IBAN}/><span>HESAP SAHİBİ</span><CopyAccountOwner name="Nuran Uçar" /><img src="/payment/vakifbank-qr.jpg" alt="VakıfBank QR ödeme görseli"/><p>Ödeme açıklamasına kursiyerin adını ve soyadını yazınız. Havaleyi yaptıysanız tekrar göndermeyin. Banka hareketi eşleştirildikten sonra belge işleminiz kontrol edilir.</p></section></> : <><h1>Belge Bilgileriniz</h1><p className="intro">IBAN/Havale/EFT ödemenizin belgesini doğru bilgilerle düzenleyebilmemiz için bilgileri ödeme yapacak kişi olarak siz giriniz. Banka bilgileri form tamamlandıktan sonra açılır.</p><CustomerDocumentForm token={token} /></>}
    <footer>Bilgileriniz yalnızca ödeme ve belge işlemleri kapsamında kullanılır.</footer>
  </section></main>;
}
