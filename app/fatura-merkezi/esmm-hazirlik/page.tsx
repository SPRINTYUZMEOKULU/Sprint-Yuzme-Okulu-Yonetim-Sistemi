import FinanceShell from "@/app/fatura-merkezi/finance-shell";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import EsmmAmountPreview from "./preview";
import "../style.css";
import "./style.css";
export const dynamic = "force-dynamic";
export default async function EsmmPreparationPage() {
  const profile = await requireProfile(["owner", "admin", "accounting"]);
  if (!profile.organization_id) return <main>Kurum bilgisi bulunamadı.</main>;
  const db = documentAdmin();
  const [approvals, ledger, readyRequests, gibAccepted] = await Promise.all([
    db.from("esmm_issue_approvals").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id),
    db.from("esmm_provider_ledger").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id),
    db.from("payment_document_requests").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id).eq("status","payment_received")
      .eq("document_type","e_smm"),
    db.from("esmm_provider_ledger").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id).eq("state","gib_accepted")
  ]);
  const countsError = !!(approvals.error||ledger.error||readyRequests.error||gibAccepted.error);
  return <main className="invoice-center esmm-preparation">
    <FinanceShell active="esmm" title="e-SMM Hesap Hazırlığı"/><p>Tahsilat ile brüt hizmet bedelini ayırarak makbuz örneğinin hesabını kontrol edin.</p>
    <section className="invoice-card esmm-readiness" aria-labelledby="esmm-live-status">
      <h2 id="esmm-live-status">Canlı e-SMM işlem hazırlığı</h2>
      <p>Bu sayılar SprintOS veritabanındaki kayıtlardır; İşNet portalında daha önce düzenlenmiş makbuzları kapsamaz.</p>
      {countsError ? <p role="alert" className="invoice-error">Bazı e-SMM kayıtları okunamadı. Eksik sonucu sıfır kabul etmeyiniz.</p> :
        <div className="esmm-readiness-grid">
          <div><span>Ödeme kaydı olan e-SMM talebi</span><strong>{readyRequests.count??0}</strong></div>
          <div><span>Yönetici ön onayı</span><strong>{approvals.count??0}</strong></div>
          <div><span>Sağlayıcı işlem kaydı</span><strong>{ledger.count??0}</strong></div>
          <div><span>GİB kabulü kayıtlı</span><strong>{gibAccepted.count??0}</strong></div>
        </div>}
      <p><strong>{process.env.ISNET_LIVE_ORGANIZATION_ID === profile.organization_id && process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim() ? "Canlı servis ayarları tanımlı. Güncel bağlantıyı Makbuzlar ekranından sorgulayabilirsiniz." : "Canlı servis için kurum veya mükellef ayarı eksik."}</strong></p>
      <Link className="bill-link" href="/fatura-merkezi/guvenli?durum=makbuz">Canlı kesim listesine git</Link>
      <p><Link href="/fatura-merkezi/esmm-test">İşNet test ortamı · sentetik tek gönderim ve GİB rapor sorgusu (yalnız yönetici)</Link></p>
    </section>
    <EsmmAmountPreview/>
    <p>Bu hesaplama örnektir. Gerçek kesim, ilgili tahsilatın ayrıntı ekranında yönetici onayıyla yapılır.</p>
  </main>;
}
