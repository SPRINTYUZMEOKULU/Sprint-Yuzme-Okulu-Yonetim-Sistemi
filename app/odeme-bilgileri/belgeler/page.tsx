import StaffRecipient from "./staff-recipient";
import ReceiptProgress from "@/app/fatura-merkezi/receipt-progress";
import {ReceiptType,ServiceCheck} from "./receipt-steps";
import {calculateZeroDeductionEsmm} from "@/lib/invoicing/esmm-zero-deduction";
import FinanceShell from "@/app/fatura-merkezi/finance-shell";
import RecipientInfo from "@/app/fatura-merkezi/guvenli/recipient-info";
import {recipientFields} from "@/app/fatura-merkezi/guvenli/recipient-fields";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import { hasDocumentDetails, isReceivedBankPayment } from "@/lib/payments/document-state";
import LiveReceipt from "./live-esmm";
import MatchPayment from "./match-payment";
import EsmmApproval from "./esmm-approval";
import ManualEsmmForm from "./manual-esmm-form";
import "./style.css";

export const dynamic = "force-dynamic";
const money = (value: number | string | null) => value == null ? "Tutar belirtilmedi" : `${Number(value).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`;
const date = (value: string | null) => value ? new Date(value).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }) : "—";
const labels: Record<string, string> = { waiting_customer: "Müşteri bilgileri bekleniyor", customer_completed: "Bilgiler tamamlandı", waiting_payment: "Ödeme eşleştirmesi bekleniyor", payment_received: "Ödeme eşleştirildi · Fatura bekliyor", document_pending: "Belge işlemi bekliyor", document_created: "Belge oluşturuldu", document_sent: "Belge gönderildi", error: "İşlem hatası", cancelled: "İptal edildi" };

export default async function PaymentDocumentReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireProfile(["owner", "admin", "accounting"]);
  const params = await searchParams;
  if (Object.keys(params).length === 0) redirect("/fatura-merkezi/guvenli");
  const requestId = typeof params.requestId === "string" ? params.requestId : "";
  const studentId = typeof params.studentId === "string" ? params.studentId : "";
  if (!profile.organization_id) return <main>Kurum bilgisi bulunamadı.</main>;
  const db = documentAdmin();
  let query = db.from("payment_document_requests").select("id,student_id,enrollment_id,payment_id,expected_amount,status,recipient_entry_source,recipient_type,recipient_name,tax_identity_number,tax_office,address,city,district,postal_code,email,phone,customer_consent_at,customer_completed_at,expires_at,document_type,document_number,document_status,updated_at,provider_document_id,document_pdf_url,document_xml_url,created_at", { count: "exact" }).eq("organization_id", profile.organization_id).order("created_at", { ascending: false }).limit(50);
  let bankQuery = db.from("student_payments").select("id,student_id,amount,received_at,description", { count: "exact" }).eq("organization_id", profile.organization_id).in("payment_method", ["bank_transfer", "eft"]).eq("payment_status", "received").is("cancelled_at", null).order("received_at", { ascending: false }).limit(25);
  if (studentId) { query = query.eq("student_id", studentId); bankQuery = bankQuery.eq("student_id", studentId); }
  if (requestId) query = query.eq("id", requestId);
  const [requestsResult, bankResult] = await Promise.all([query, bankQuery]);
  const rows = requestsResult.data || [];
  const bankRows = bankResult.data || [];
  // Reuse the same document-request ID for both VakıfBank review and secure-link flows.
  const requestIds = rows.map(row => row.id);
  const bankEntryResult = requestIds.length
    ? await db.from("invoice_bank_matches")
        .select("id,document_request_id,amount,currency,occurred_at,status,reviewed_at,split")
        .eq("organization_id", profile.organization_id)
        .in("document_request_id", requestIds)
    : { data: [], error: null };
  const bankEntries = bankEntryResult.data || [];
  const approvalsResult = requestIds.length
    ? await db.from("esmm_issue_approvals")
        .select("id,request_id,approved_at,issue_state")
        .eq("organization_id",profile.organization_id).in("request_id",requestIds)
    : {data:[],error:null};
  const approvals = new Map((approvalsResult.data || []).map(x=>[x.request_id,x]));
  const issuedIds=(approvalsResult.data||[]).filter(a=>a.issue_state==="issued").map(a=>a.id);
  const archived=issuedIds.length?await db.from("esmm_provider_ledger").select("approval_id,document_number,state,provider_report_status,last_checked_at").eq("organization_id",profile.organization_id).in("state",["gib_accepted","provider_confirmed"]).in("approval_id",issuedIds):{data:[],error:null};
  const manualResult = requestIds.length
    ? await db.from("manual_esmm_reconciliation")
        .select("request_id,document_number,issue_date,verification_state")
        .eq("organization_id",profile.organization_id).in("request_id",requestIds)
    : {data:[],error:null};
  const manualReferences = new Map((manualResult.data || []).map(x=>[x.request_id,x]));



  const ids = [...new Set([...rows, ...bankRows].map(r => r.student_id))];
  const [studentsResult, paymentsResult] = ids.length ? await Promise.all([
    db.from("students").select("id,first_name,last_name").eq("organization_id", profile.organization_id).in("id", ids),
    db.from("student_payments").select("id,student_id,enrollment_id,amount,currency,payment_method,payment_status,cancelled_at,received_at,description").eq("organization_id", profile.organization_id).in("student_id", ids).order("received_at", { ascending: false }).limit(500),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const payments = paymentsResult.data || [];
  const shareLogsResult = ids.length ? await db.from("message_logs")
    .select("student_id,sent_at,recipient,metadata")
    .eq("organization_id", profile.organization_id)
    .eq("template_key", "secure_payment_link")
    .eq("status", "sent")
    .in("student_id", ids)
    .order("sent_at", { ascending: false }).limit(500)
    : { data: [], error: null };
  const shareLogs = shareLogsResult.data || [];

  const names = new Map((studentsResult.data || []).map(s => [s.id, `${s.first_name || ""} ${s.last_name || ""}`.trim()]));
  const error = requestsResult.error || bankResult.error || studentsResult.error || paymentsResult.error || bankEntryResult.error || shareLogsResult.error || approvalsResult.error || manualResult.error || archived.error;
  const canMatch = ["owner", "admin"].includes(profile.role);
  const configured=profile.organization_id===process.env.ISNET_LIVE_ORGANIZATION_ID && /^\d{10,11}$/.test(process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim()||"");
  return <main className="document-review"><FinanceShell active="receipts" title={requestId?"Tahsilat ve belge":"Makbuzlar"}/>
    
    <div className="bill-tools">
      <Link className="bill-link" href="/fatura-merkezi/guvenli?durum=makbuz">Kesim adımları</Link>
      {requestId&&<Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Tüm talepler</Link>}
      {canMatch && (configured?<ServiceCheck/>:<p role="alert">Canlı kesim için kurum veya mükellef ayarı eksik.</p>)}
    </div>
    {error ? <section role="alert" className="integration-notice">Ödeme / belge verileri tam yüklenemedi. Lütfen tekrar deneyiniz; boş liste işlem olmadığı anlamına gelmez.</section> : <>
    <section>{!requestId&&<><h2>Belge talepleri</h2><p>{requestsResult.count || 0} talep · En yeni {rows.length} kayıt gösteriliyor. Bu sayı tüm işlem durumlarını kapsar. Kesim için “Kesim adımları” listesini açın.</p>{payments.length === 500 ? <p>Ödeme seçeneklerinde son 500 kayıt gösteriliyor. Eski kayıtlar için kursiyer filtresini kullanınız.</p> : null}</>}
    {!rows.length ? <div className="empty">{requestId ? "Bu belge talebi bulunamadı." : "Henüz güvenli ödeme talebi bulunmuyor."}</div> : null}
    <div className="request-list">{rows.map(row => {
      const linked = payments.find(p => p.id === row.payment_id);
      const importedBank = bankEntries.filter(entry => entry.document_request_id === row.id);
      const shared = shareLogs.find(log =>
        log.student_id === row.student_id &&
        (log.metadata as Record<string, unknown> | null)?.document_request_id === row.id);
      const options = payments.filter(p => p.student_id === row.student_id && (!row.enrollment_id || p.enrollment_id === row.enrollment_id) && isReceivedBankPayment(p) && (row.expected_amount == null || Math.round(Number(row.expected_amount) * 100) === Math.round(Number(p.amount) * 100)));
      const verified = Boolean(row.enrollment_id && linked && options.some(p=>p.id===row.payment_id));
      const missing = !hasDocumentDetails(row) || (row.city?.trim().length||0)<2 || (row.district?.trim().length||0)<2 || (row.address?.trim().length||0)<5 || (row.recipient_name?.trim().length||0)<2 || /^(\d)\1+$/.test(row.tax_identity_number||"");
      const hasDocument = Boolean(row.document_number || row.provider_document_id || row.document_pdf_url || row.document_xml_url) || ["document_created", "document_sent"].includes(row.status);
      const approval = approvals.get(row.id);
      const tracking=archived.data?.find(l=>l.approval_id===approval?.id&&l.document_number===row.document_number);
      const portalReference = manualReferences.get(row.id);
      const canPreapprove = canMatch && verified && row.status === "payment_received" &&
        row.document_type === "e_smm" && !!row.payment_id &&
        !missing && !hasDocument && !portalReference && row.document_status === "not_created";

      const paid=verified && row.status==="payment_received" && Number(row.expected_amount)>0;
      const classify=paid && !missing && row.document_type==="pending_classification" && !approval && !portalReference && !hasDocument && row.document_status==="not_created";
      let totals;
      if(paid && !hasDocument && !portalReference && !missing){
        try{totals=calculateZeroDeductionEsmm(String(row.expected_amount),"collected",{vatRate:"20",stoppageRate:"0",withholdingRate:"0"})}catch{}
      }
      const canSend=canPreapprove && !!linked?.description?.trim() && !!totals && configured;
      const next=portalReference?"Portal kaydı mevcut":hasDocument?"Belge kaydı mevcut":approval && approval.issue_state!=="not_sent"?"Durumu sorgulayın":
        row.status==="cancelled"?"İptal edildi":row.status==="error"?"İşlem hatası":missing?"Alıcı bilgileri eksik":!paid?"Tahsilat eşleştirmesini kontrol edin":
        classify?"Belge türü bekliyor":row.document_type!=="e_smm"?"Belge türünü inceleyin":!linked?.description?.trim()?"Dekont açıklaması eksik":
        !totals?"Tutar dağılımını kontrol edin":!configured?"Servis ayarı eksik":!canMatch?"Yönetici işlemi gerekli":!canPreapprove?"Talebi inceleyin":approval?"Kesim onayı bekliyor":"Ön onay bekliyor";
      const href="/odeme-bilgileri/belgeler?requestId="+row.id;
      return <article key={row.id}>
        <div className="request-title"><Link href={requestId?`/ogrenciler/${row.student_id}`:href}>{names.get(row.student_id)||"Kursiyer Dosyası"}</Link><strong>{money(row.expected_amount)}</strong></div>
        <div className="receipt-meta">{date(row.created_at)} · {row.recipient_name||"Alıcı bekleniyor"}</div>
        <div className="receipt-summary"><span className="status">{next}</span>{!requestId&&<Link className="bill-link" href={href}>İncele →</Link>}</div>
        {row.document_number && row.document_type==="e_smm" && <ReceiptProgress id={row.id} number={row.document_number} detail tracking={tracking} accepted={tracking?.state==="gib_accepted"} sent={row.status==="document_sent"} files={!!(row.document_pdf_url||row.document_xml_url)}/>}
        {requestId&&<>
        {!hasDocument&&<ol className="receipt-track">{["Tahsilat","Alıcı","e-SMM","Ön onay","Kesim"].map((label,i)=><li key={label} data-done={[verified,!missing,row.document_type==="e_smm",!!approval,!!row.document_number][i]}>{label}</li>)}</ol>}
        {paid && !hasDocument && !portalReference && !missing && <div className="receipt-review">
         <strong>Yüzme kursu · {linked?.payment_method==="eft"?"EFT":"Havale"} · {date(linked?.received_at||null)}</strong>
         <p>Dekont açıklaması · {linked?.description || "Eksik"}</p>
         {totals?<div className="bill-totals"><span>Brüt hizmet<b>{money(totals.grossAmount)}</b></span><span>KDV %20<b>{money(totals.vatTaxAmount)}</b></span><span>Tahsilat<b>{money(totals.payableAmount)}</b></span></div>:<p>Bu tutar mevcut vergi profiliyle hesaplanamadı.</p>}
         <small>Kesim önizlemesi · Stopaj %0, tevkifat %0. Farklı profil gerekiyorsa devam etmeyin.</small></div>}
        {!hasDocument && !portalReference && row.status!=="cancelled" && <div className="cut-next">
          <strong>Canlı e-SMM kesimi</strong>
          <p>{!canMatch?"Kesim için yönetici yetkisi gerekli.":approval && approval.issue_state!=="not_sent"?"Yeniden kesmeyin. İşNet durumunu kontrol edin.":missing?"Önce alıcı bilgilerini ve form onayını tamamlayın.":!paid?"Önce bu kayda ait banka tahsilatını doğrulayın.":classify?"Belge türünü doğruladıktan sonra ön onaya geçin.":canSend && !approval?"Ön onayı kaydettiğinizde canlı kesim düğmesi açılır.":canSend && approval?.issue_state==="not_sent"?"Son kontrolü yapıp Canlı e-SMM kes düğmesini kullanın.":next}</p>
        </div>}
        <RecipientInfo fields={recipientFields(row)} />
        {missing && !hasDocument && row.status!=="cancelled" && <p className="warning">Kimlik, açık adres, il, ilçe ve form onayını kontrol edin. <Link href={"/odeme-bilgileri?studentId="+row.student_id+"&requestId="+row.id}>Alıcı formu bağlantısını aç</Link></p>}
        {canMatch && paid && missing && !row.customer_completed_at && !row.customer_consent_at && !approval && !hasDocument && !portalReference && row.document_status==="not_created" && ["pending_classification","e_smm"].includes(row.document_type) &&
          <StaffRecipient key={row.id} id={row.id} version={row.updated_at} payment={row.payment_id} amount={Number(row.expected_amount)} expand={params.giris==="elle"}
            initial={{name:row.recipient_name||"",kind:row.recipient_type||"individual",address:row.address||"",office:row.tax_office||"",city:row.city||"",town:row.district||""}}/>}
        {classify && (canMatch?<ReceiptType key={row.id} id={row.id} payment={row.payment_id!} amount={Number(row.expected_amount)} version={row.updated_at||""}/>:<p>Belge türünü yönetici doğrulamalı.</p>)}
        <details className="bill-details"><summary>Tahsilat ve işlem geçmişi</summary><p>{labels[row.status]}</p><dl><dt>Talep tarihi</dt><dd>{date(row.created_at)}</dd><dt>Belge alıcısı</dt><dd>{row.recipient_name || "Henüz girilmedi"}</dd><dt>Belge bilgileri</dt><dd>{missing ? "Eksik / müşteri onayı bekleniyor" : "Tamamlandı"}</dd><dt>WhatsApp paylaşımı</dt><dd>{shared ? `Personel gönderim onayı · ${date(shared.sent_at)} · Teslimat doğrulanmadı` : "Gönderim onayı kaydı yok (bağlantı oluşturulmuş olabilir)"}</dd><dt>VakıfBank ekstresi</dt><dd>{importedBank.length ? importedBank.map(entry => `${money(entry.amount)} · ${date(entry.occurred_at)} · ${entry.split?"Ortak havale payı":"Ekstre eşleşmesi"}`).join(" | ") : "Ekstre eşleşmesi yok · Kasa bilgisi aşağıda"}</dd><dt>Ödeme kaydı</dt><dd>{row.payment_id ? (linked && verified ? `${linked.payment_method==="eft"?"EFT":"Havale"} · ${money(linked.amount)} · ${date(linked.received_at)}` : "Bağlı ödeme kontrol edilmeli") : "SprintOS tahsilatı henüz eşleştirilmedi"}</dd><dt>Belge numarası</dt><dd>{row.document_number || "Henüz oluşturulmadı"}</dd><dt>Belge türü</dt><dd>{row.document_type === "e_smm" ? "e-SMM" : row.document_type === "pending_classification" ? "Yönetici doğrulaması bekleniyor" : row.document_type}</dd></dl>
        </details>
        {!hasDocument && !["cancelled", "error"].includes(row.status) && Date.parse(row.expires_at) <= Date.now() ? <p className="warning">Müşteri bağlantısının süresi dolmuş. Gerekirse kursiyer dosyasından yeni bağlantı oluşturunuz.</p> : null}
        {portalReference ? <p className="status"><strong>Portaldan kesilmiş e-SMM referansı: {portalReference.document_number}</strong> · {portalReference.issue_date} · PDF/XML ve sağlayıcı doğrulaması bekleniyor. Yeni e-SMM kesilmemeli.</p> : null}
        {canMatch && approval?.issue_state==="issued" && hasDocument && !portalReference && profile.organization_id===process.env.ISNET_LIVE_ORGANIZATION_ID && <><LiveReceipt id={row.id} sent={true}/>{tracking?.state==="gib_accepted"?<p>Özel arşiv · <a href={`/fatura-merkezi/belge/${row.id}/pdf?archive=1`}>PDF</a> · <a href={`/fatura-merkezi/belge/${row.id}/xml?archive=1`}>XML</a></p>:<p>PDF ve XML için rapor durumunu sorgulayın.</p>}</>}
        {canMatch && (canSend || approval?.issue_state==="uncertain" || approval?.issue_state==="sending") && approval && !portalReference && !hasDocument && profile.organization_id === process.env.ISNET_LIVE_ORGANIZATION_ID && process.env.ISNET_LIVE_ISSUER_TAX_CODE && ["not_sent","sending","uncertain"].includes(approval.issue_state) ? <LiveReceipt id={row.id} sent={approval.issue_state !== "not_sent"} /> : null}
                {approval ? !hasDocument && <p className="status"><strong>e-SMM yönetici ön onayı kayıtlı · {date(approval.approved_at)}</strong> · Durum: {approval.issue_state === "not_sent" ? "İşNet'e gönderilmedi" : "Sağlayıcı durumunu ayrıca kontrol edin"}</p>
          : canSend ? <EsmmApproval requestId={row.id} /> : null}
        {canMatch && row.status === "waiting_payment" && !row.payment_id && !missing ? (options.length ? <MatchPayment requestId={row.id} payments={options.map(p => ({ id: p.id, label: `${money(p.amount)} · ${date(p.received_at)}` }))} /> : <p className="warning">Bu kursiyer / dönem ve tutarla eşleşen alınmış havale/EFT kaydı yok. Ödeme Merkezini kontrol ediniz.</p>) : null}
        {row.payment_id && ["payment_received","document_pending","document_created","document_sent"].includes(row.status) && <details className="bill-details" open={hasDocument}>
          <summary>Mevcut belgeyi paylaş veya incele</summary>
          <p>Bu bölüm önceden düzenlenmiş belgeler içindir. PDF paylaşımı yeni bir makbuz oluşturmaz.</p>
        {row.payment_id && ["payment_received", "document_pending", "document_created", "document_sent"].includes(row.status) ?
          <Link href={`/odeme-bilgileri/belgeler/paylas/${row.id}`}>Mevcut PDF’yi paylaş</Link> : null}
        {!portalReference && !approval && canPreapprove ? <ManualEsmmForm requestId={row.id} /> : null}
        </details>}
        {canMatch && !hasDocument && !portalReference ? <p><Link href={`/odeme-bilgileri/belgeler/hazirla/${row.id}`}>NetteFatura portalı için bilgileri incele</Link></p> : null}
      </>}
      </article>;
    })}</div></section>
    {!requestId && <details className="bill-details"><summary>Havale ve EFT kayıtları</summary><section><h2>SprintOS'a Kaydedilen Havale / EFT Ödemeleri</h2><p>{bankResult.count || 0} ödeme · En yeni {bankRows.length} kayıt. Bu sayı banka hesabındaki toplam hareket sayısı değildir.</p>{!bankRows.length ? <p className="empty">Kayıtlı havale/EFT ödemesi bulunamadı.</p> : null}<div className="request-list">{bankRows.map(row => <article key={row.id}><div className="request-title"><Link href={`/ogrenciler/${row.student_id}`}>{names.get(row.student_id) || "Kursiyer Dosyası"}</Link><strong>{money(row.amount)}</strong></div><p>{date(row.received_at)}</p><p>{row.description || "Açıklama girilmemiş"}</p><Link href={`/odeme-bilgileri?studentId=${encodeURIComponent(row.student_id)}`}>Ödeme bilgilerini aç</Link></article>)}</div></section></details>}
    </>}
  </main>;
}
