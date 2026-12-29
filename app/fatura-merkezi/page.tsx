import ReceiptProgress from "@/app/fatura-merkezi/receipt-progress";
import FinanceShell from "@/app/fatura-merkezi/finance-shell";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import { documentAdmin } from "@/lib/payments/document-admin";
import "./style.css";

export const dynamic = "force-dynamic";

const typeNames: Record<string,string> = {
  e_smm: "e-SMM", e_invoice: "e-Fatura", e_archive: "e-Arşiv",
  pending_classification: "Belge türü doğrulanmalı"
};
const statusNames: Record<string,string> = {
  waiting_customer: "Veli belge bilgisi bekleniyor",
  customer_completed: "Müşteri bilgileri tamamlandı",
  waiting_payment: "Ödeme eşleştirmesi bekleniyor",
  payment_received: "Belge onayı bekleniyor",
  document_pending: "Belge işlemi bekliyor",
  document_created: "Sağlayıcı belge doğrulaması gerekli",
  document_sent: "Sistemde gönderildi olarak işaretli",
  error: "İşlem hatası", cancelled: "İptal edildi"
};
const money = (v:number|string|null) => v == null ? "Tutar girilmedi" :
  `${Number(v).toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})} TL`;
const when = (v:string|null) => v ? new Date(v).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul"}) : "—";
const awaiting = ["waiting_customer","customer_completed","waiting_payment","payment_received","document_pending","error"];

export default async function InvoiceCenter({searchParams}:{
  searchParams:Promise<Record<string,string|string[]|undefined>>
}) {
  const profile = await requireProfile(["owner","admin","accounting"]);
  if (!profile.organization_id) return <main>Kurum bilgisi bulunamadı.</main>;
  const params = await searchParams;
  if (!params.tab && !params.page) redirect("/fatura-merkezi/guvenli");
  const archive = params.tab === "created";
  const issued = params.tab === "issued";
  const page = Math.max(0,Math.min(10000,Number.parseInt(String(params.page||"0"),10)||0));
  const db = documentAdmin();

  // The "issued" tab is deliberately limited to records explicitly marked as sent
  // in SprintOS. It is not a guarantee of GIB acceptance or a provider archive sync.
  let documentQuery = db.from("payment_document_requests")
    .select("id,student_id,payment_id,recipient_name,expected_amount,document_type,document_number,provider_document_id,document_status,document_pdf_url,document_xml_url,status,created_at",{count:"exact"})
    .eq("organization_id",profile.organization_id);
  if (archive) {
    documentQuery = documentQuery.in("status",["document_created","document_sent"])
      .not("document_number","is",null).neq("document_number","");
  } else if (issued) {
    documentQuery = documentQuery.eq("status","document_sent");
  } else {
    documentQuery = documentQuery.or("document_number.not.is.null,provider_document_id.not.is.null,status.in.(document_created,document_sent)");
  }

  const [documents, bank, pending, issuedCount, requests] = await Promise.all([
    documentQuery.order(archive?"updated_at":"created_at",{ascending:false}).order("id",{ascending:false}).range(page*25,page*25+24),
    db.from("invoice_bank_entries").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id).eq("status","review"),
    db.from("payment_document_requests").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id).in("status",awaiting),
    db.from("payment_document_requests").select("id",{count:"exact",head:true})
      .eq("organization_id",profile.organization_id).eq("status","document_sent"),
    db.from("payment_document_requests")
      .select("id,student_id,payment_id,recipient_name,expected_amount,status,created_at,expires_at,city,district")
      .eq("organization_id",profile.organization_id).in("status",awaiting)
      .order("created_at",{ascending:false}).limit(15)
  ]);

  const ids=(documents.data||[]).map(r=>r.id);
  const approvals=ids.length?await db.from("esmm_issue_approvals").select("request_id,id").eq("organization_id",profile.organization_id).eq("issue_state","issued").in("request_id",ids):{data:[],error:null};
  const keys=(approvals.data||[]).map(a=>a.id);
  const ledger=keys.length?await db.from("esmm_provider_ledger").select("approval_id,document_number,state,provider_report_status,last_checked_at").eq("organization_id",profile.organization_id).in("state",["gib_accepted","provider_confirmed"]).in("approval_id",keys):{data:[],error:null};
  const tracking=(id:string,num:string)=>ledger.data?.find(l=>l.document_number===num&&approvals.data?.some(a=>a.request_id===id&&a.id===l.approval_id));
  const verified=(id:string,num:string)=>tracking(id,num)?.state==="gib_accepted";
  const studentIds = [...new Set([...(requests.data||[]),...(documents.data||[])].map(x=>x.student_id).filter(Boolean))];
  const students = studentIds.length
    ? await db.from("students").select("id,first_name,last_name")
        .eq("organization_id",profile.organization_id).in("id",studentIds)
    : {data:[],error:null};
  const studentNames = new Map((students.data||[]).map(s => [s.id,
    `${s.first_name||""} ${s.last_name||""}`.trim()]));
  const errors = [documents.error,bank.error,pending.error,issuedCount.error,requests.error,students.error].filter(Boolean);

  return <main className="invoice-center">
    <FinanceShell active={archive?"created":issued?"issued":"overview"} title={archive?"Kesilen Belgeler":issued?"Gönderilen Belgeler":"Genel Bakış"}/>

    {errors.length>0 ? <p className="invoice-error" role="alert">
      Bazı bilgiler yüklenemedi. Eksik verileri sıfır işlem olarak değerlendirmeyiniz. Sayfayı yenileyip tekrar deneyiniz.
    </p> : null}

    <section className="invoice-grid" aria-label="İşlem özeti">
      <div><span>Banka incelemesi</span><strong>{bank.error?"—":bank.count??0}</strong>
        <Link href="/fatura-merkezi/banka">Hareketleri incele</Link></div>
      <div><span>İşlem bekleyen belge</span><strong>{pending.error?"—":pending.count??0}</strong>
        <Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Belgeleri kontrol et</Link></div>
      <div><span>Gönderildi olarak işaretli</span><strong>{issuedCount.error?"—":issuedCount.count??0}</strong>
        <Link href="/fatura-merkezi?tab=issued">Kayıtları görüntüle</Link></div>
    </section>

    <p className="bill-scope">İşlem bekleyenler, form veya tahsilat bekleyen, belge işlemi süren ve hata alan talepleri kapsar. Kesim için <Link href="/fatura-merkezi/guvenli?durum=makbuz">ödemesi ve formu tamamlananları inceleyin</Link>.</p>
    {!archive && !issued && <section className="invoice-notice" aria-labelledby="integration-status">
      <h2 id="integration-status">İşNet / NetteFatura bağlantı durumu</h2>
      <p><strong>{process.env.ISNET_LIVE_ORGANIZATION_ID === profile.organization_id && process.env.ISNET_LIVE_ISSUER_TAX_CODE?.trim() ? "Bu kurumun canlı servis ayarları tanımlı. İşNet yetkisi ayrıca doğrulanmalı." : "Canlı servis için kurum veya mükellef ayarı eksik."}</strong> Makbuzlar ekranında alıcı bilgileri tamamlanmış, ödemesi doğrulanmış e-SMM talepleri yönetici ön onayına sunulur. Önce İşNet’te daha önce kesim yapılmadığını kontrol edin.</p>
      <p>Banka Excel dosyası ve gönderildi işaretleri kesin tahsilat ya da GİB kabulü anlamına gelmez. İlk gerçek belge için mali müşavir tarafından hizmet ve vergi profili, yönetici tarafından tahsilat ve alıcı bilgileri doğrulanmalıdır. <Link href="/fatura-merkezi/guvenli">Güvenli Ödeme Bilgileri</Link><Link href="/fatura-merkezi/esmm-hazirlik">e-SMM hazırlık ve kontrol ekranı</Link></p>
    </section>}

    {!issued && !archive ? <section className="invoice-pending">
      <div className="invoice-section-heading">
        <div><h2>İşlem Bekleyen Talepler</h2><p>En yeni 15 talep · Belgeler burada oluşturulmaz.</p></div>
        <Link href="/odeme-bilgileri/belgeler?tab=makbuzlar">Tüm taleplere git</Link>
      </div>
      {requests.error || students.error ? <p role="alert">Bekleyen talepler yüklenemedi.</p> :
        !(requests.data||[]).length ? <p className="invoice-card">Şu anda işlem bekleyen talep bulunmuyor.</p> :
        <div className="invoice-request-list">{(requests.data||[]).map(row=><article className="invoice-request" key={row.id}>
          <div><strong>{studentNames.get(row.student_id)||"Kursiyer"}</strong>
            <p>{statusNames[row.status]||"Yönetici kontrolü gerekli"}</p>
            {row.status!=="waiting_customer"&&(!row.city?.trim()||!row.district?.trim())?<p>Belge hazırlığı için alıcının il / ilçe bilgisi kontrol edilmeli.</p>:null}
            <small>{when(row.created_at)} · {row.recipient_name||"Belge alıcısı bekleniyor"}</small></div>
          <div className="invoice-request-end"><b>{money(row.expected_amount)}</b>
            <Link href={`/odeme-bilgileri/belgeler?studentId=${encodeURIComponent(row.student_id)}&requestId=${encodeURIComponent(row.id)}`}>Talebi incele</Link>
            {row.payment_id && ["payment_received", "document_pending"].includes(row.status) ?
              <Link href={`/odeme-bilgileri/belgeler/paylas/${row.id}`}>Veliye PDF paylaşımı</Link> : null}</div>
        </article>)}</div>}
    </section> : null}

    <section>
      <div className="invoice-section-heading">
        <div><h2>{archive?"Kesilen Belgeler":issued?"Gönderildi Olarak İşaretlenen Belgeler":"Sisteme Bağlanan Belge Kayıtları"}</h2>
          <p>{archive?"SPRİNT OS üzerinden kesilen belgeler, İşNet belge numarası döndüğünde burada görünür. Doğrudan İşNet portalında kesilenler otomatik aktarılmaz. GİB kabulü ve veliye gönderim ayrıca kontrol edilir.":issued?"Bu liste yalnızca SprintOS'ta gönderildi durumuna alınmış kayıtları gösterir.":"Numarası veya sağlayıcı kimliği oluşmuş kayıtlar. Bunlar mutlaka GİB tarafından kabul edilmiş değildir."}</p></div>
        <span className="invoice-count">{documents.error?"—":`${documents.count??0} kayıt`}</span>
      </div>
      {documents.error ? <p role="alert">Belge listesi yüklenemedi.</p> :
        !documents.data?.length ? <div className="invoice-card">{archive?"Henüz numarası doğrulanmış bir belge yok.":issued?"Sistemde gönderildi olarak işaretlenen belge bulunmuyor.":"Sisteme bağlanan belge bulunmuyor. Bekleyen işlemleri yukarıdan inceleyebilirsiniz."}</div> :
        documents.data.map(row=><article key={row.id} className="invoice-card">
          <div className="invoice-document-head"><h3>{row.document_number||"Numara doğrulanmadı"}</h3>
            <span>{row.document_number && row.status==="document_created"?"Belge numarası alındı":statusNames[row.status]||"Sağlayıcı doğrulaması gerekli"}</span></div>
          <dl>
            <dt>Kursiyer</dt><dd>{studentNames.get(row.student_id)||"—"}</dd>
            <dt>Talep tutarı</dt><dd>{money(row.expected_amount)}</dd>
            <dt>Belge alıcısı</dt><dd>{row.recipient_name||"Kontrol gerekli"}</dd>
            <dt>Belge türü</dt><dd>{typeNames[row.document_type]||"Belge türü doğrulanmalı"}</dd>

            {row.document_type!=="e_smm"&&<><dt>Belge durumu</dt><dd>{statusNames[row.status]||"Kontrol gerekli"}</dd></>}
          </dl>
          {row.document_number && row.document_type==="e_smm" && <ReceiptProgress tracking={tracking(row.id,row.document_number)} id={row.id} number={row.document_number} accepted={verified(row.id,row.document_number)} unavailable={!!(ledger.error||approvals.error)} sent={row.status==="document_sent"} files={!!(row.document_pdf_url||row.document_xml_url)}/>}
          <div className="invoice-actions">
            {row.document_number&&verified(row.id,row.document_number)&&["owner","admin"].includes(profile.base_role||"")&&<><a href={"/fatura-merkezi/belge/"+row.id+"/pdf?archive=1"}>PDF aç</a><a href={"/fatura-merkezi/belge/"+row.id+"/xml?archive=1"}>XML aç</a></>}
            <Link href={`/ogrenciler/${row.student_id}`}>Kursiyer Dosyası</Link>
            {row.payment_id && ["payment_received", "document_pending", "document_created", "document_sent"].includes(row.status) ?
              <Link href={`/odeme-bilgileri/belgeler/paylas/${row.id}`}>Veliye PDF paylaşımı</Link> : null}
            {row.document_pdf_url?<Link target="_blank" rel="noopener noreferrer" href={`/fatura-merkezi/belge/${row.id}/pdf`}>PDF Aç</Link>:null}
            {row.document_xml_url?<Link target="_blank" rel="noopener noreferrer" href={`/fatura-merkezi/belge/${row.id}/xml`}>XML Aç</Link>:null}
          </div>
        </article>)}
      <nav aria-label="Belge sayfaları">
        {page>0?<Link href={`/fatura-merkezi?tab=${archive?"created":issued?"issued":"overview"}&page=${page-1}`}>Önceki</Link>:null}
        {(documents.count||0)>(page+1)*25?<Link href={`/fatura-merkezi?tab=${archive?"created":issued?"issued":"overview"}&page=${page+1}`}>Sonraki</Link>:null}
      </nav>
    </section>
  </main>;
}
