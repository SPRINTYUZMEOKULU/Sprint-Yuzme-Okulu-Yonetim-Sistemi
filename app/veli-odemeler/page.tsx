import Link from "next/link";

import GuardianInvoiceList from "./guardian-invoice-list";
import PendingSubmitButton from "@/app/ogrenciler/[id]/pending-submit-button";
import { openGuardianBankPayment } from "./actions";
import HistoryPagination from "@/app/veli-paneli/history-pagination";
import {loadGuardianPage} from "@/lib/guardian/page-context";
import {
  formatDate,
  formatMoney,
} from "@/lib/guardian/data";
import { EmptyGuardian, GuardianHeader, StatusPill } from "@/app/veli-paneli/guardian-ui";
import { guardianCombinedReminder, guardianObligationSummary, paymentPresentation, installmentPresentation, guardianPaymentSummary } from "@/lib/guardian/payment-summary";
import "@/app/veli-paneli/veli.css";
const knownErrors = new Set([
  "Kursiyere erişim doğrulanamadı.",
  "Ödeme bilgileri şu anda doğrulanamadı.",
  "Güncel kayıtta açık borç bulunmuyor.",
  "Mevcut ödeme işlemi kontrol edilemedi.",
  "Önceki havale işleminizin durumu için Sprint yönetimiyle iletişime geçiniz.",
  "Ödeme işlemi güncellenmiş. Lütfen tekrar deneyiniz.",
  "Ödeme işlemi başlatılamadı. Lütfen tekrar deneyiniz.",
  "Başka bir ödeme işlemi hazırlanmış. Lütfen sayfayı yenileyip tekrar deneyiniz."
]);
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ child?: string; previewGuardian?:string;page?:string;paymentError?:string;step?:string }>;
}) {
  const query=await searchParams; const {profile,data,previewGuardian}=await loadGuardianPage(query,"payments");
  if(!data.selected) return <main className="guardianShell"><GuardianHeader previewGuardian={previewGuardian} name={profile.full_name || "Değerli Velimiz"} students={data.students} issues={data.issues}/><div className="guardianContent"><EmptyGuardian title="Bağlı kursiyer bulunamadı" text="Hesabınıza aktif kursiyer bağlandığında ödeme bilgileri burada görüntülenir."/></div></main>;
  const history=data.paymentHistory??data.payments;
  const financeReady=!data.issues.some(issue=>issue.startsWith("Ödeme") || issue.startsWith("Kayıt"));
  const planResult = {data:data.paymentPlan};
  const installments = data.paymentPlan?.status==="cancelled"?[]:data.paymentInstallments;
  const {paid, price, debt, excess} = guardianPaymentSummary(data.enrollment, data.coursePackage, data.payments, data.paymentPlan);
  const extras=guardianObligationSummary(data.obligations||[]);
  const totalDebt=debt+extras.debt;
  const due=financeReady ? guardianCombinedReminder(data.enrollment,debt,data.paymentInstallments,data.paymentPlan,data.obligations||[]) : null;
  const payable = financeReady && (Boolean(data.enrollment?.id && debt > 0) || extras.open.length > 0);
  const canPay = payable && !previewGuardian;
  return (
    <main className="guardianShell">
      <GuardianHeader previewGuardian={previewGuardian}
        name={profile.full_name || "Değerli Velimiz"}
        issues={data.issues} students={data.students}
        selectedId={data.selected?.id}
      />
      <div className="guardianContent">
        {query.paymentError?<><h1>İşlem durumu</h1>
        {query.paymentError && <section id="guvenli-odeme" role="alert" className="vCard vPayError">
          <h2>İşlem başlatılamadı</h2>
          <p>{knownErrors.has(query.paymentError) ? query.paymentError : "Ödeme durumunuzu kontrol edin."}</p>
          <p>Havale yaptıysanız tekrar göndermeyin. <Link href={`/veli-paneli?view=destek&child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Destek al ›</Link></p>
        </section>}
        {payable && <Link className="vBtn" href={`/veli-odemeler?child=${data.selected.id}&step=pay${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Tekrar dene</Link>}
        <Link href={`/veli-odemeler?child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Ödemelere dön ›</Link></>:query.step==="pay"?<><h1>Güvenli ödeme</h1>
        {payable&&<section className="vHero"><small>SPRİNT YÜZME OKULU</small><h2>{formatMoney(totalDebt)}</h2>Toplam açık bakiye</section>}
        <section className="vCard"><h2>Ödeme özeti</h2><div className="vLine">Öğrenci<b>{data.selected.first_name} {data.selected.last_name}</b></div><div className="vLine">Paket<b>{data.coursePackage?.name||"—"}</b></div>      {data.enrollment && <div className="sprintPeriod portalPeriod" role="group" aria-label="Kayıt dönemi"><span>Başlangıç <strong>{data.enrollment.start_date ? formatDate(data.enrollment.start_date) : "Belirlenmedi"}</strong></span><span>Planlanan bitiş <strong>{data.enrollment.planned_end_date ? formatDate(data.enrollment.planned_end_date) : "Belirlenmedi"}</strong></span></div>}
</section>
        {!canPay&&!query.paymentError&&<p className="vCard">{previewGuardian?"Yönetici önizlemesinde ödeme başlatılamaz.":!financeReady?"Bakiye doğrulanamadı.":"Ödenebilir açık kalem yok."}</p>}
                {payable ? <section id="guvenli-odeme" className="guardianCard guardianBankPayment">
          <div><h2>Banka havalesi</h2><p>{previewGuardian?"Veli, belge bilgilerini girdikten sonra VakıfBank IBAN’ı veya QR koduyla havale yapabilir.":"Belge bilgilerinizi girin, ardından VakıfBank IBAN’ı veya QR koduyla bankanızdan havale yapın."}</p></div>
          {canPay ? <form action={openGuardianBankPayment.bind(null, data.selected.id)}>
            <label>Ödenecek kalem
              <select name="payment_target" required>
                {data.enrollment?.id && debt > 0 ? <option value="package">Paket borcu · {formatMoney(debt)}</option> : null}
                {extras.open.map(row => <option key={row.id} value={row.id}>{row.title} · {formatMoney(installmentPresentation(row).remaining)}</option>)}
              </select>
            </label>
            <PendingSubmitButton className="guardianPayButton" pendingText="Ödeme hazırlanıyor…">Ödemeye devam et</PendingSubmitButton>
          </form> : null}
        </section> : null}

        {canPay&&<section className="vCard"><h2>Tekrar ödeme yapmayın</h2><p>Havale yaptıysanız banka kontrolü tamamlanana kadar bekleyin. Onaylanan işlemi ödeme geçmişinde görebilirsiniz.</p></section>}
        <Link href={`/veli-odemeler?child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Ödemelere dön ›</Link></>:<>
        <h1>Ödemeler</h1>
        <section className="guardianFinanceTotal sprintBalance" data-state={financeReady ? totalDebt>0 ? due?.state||"open" : "clear" : "unknown"} aria-label="Toplam ödeme özeti">
          <div>{financeReady&&totalDebt<=0&&paid>0&&<small>✓ Ödendi</small>}<b>{!financeReady ? "Ödeme bilgisi alınamadı" : totalDebt<=0 ? "Açık borcunuz yok" : due?.state==="overdue" ? "Ödemeniz gecikti" : due?.state==="today" ? "Son ödeme günü bugün" : "Kalan ödeme"}</b>
          {financeReady && <strong>{formatMoney(totalDebt)}</strong>}
          {totalDebt>0 && due?.dueDate && <span>Vade · {formatDate(due.dueDate)}{due.amount!==totalDebt && " · "+formatMoney(due.amount)}</span>}</div>
          {financeReady && extras.debt>0 && <div><span>Paket · {formatMoney(debt)}</span><span>Ek borç · {formatMoney(extras.debt)}</span></div>}
          {payable&&<Link className="vBtn" href={`/veli-odemeler?child=${data.selected.id}&step=pay${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 10H19V21H5ZM8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>Güvenli Ödeme Yap</Link>}
        </section>
        <section className="vCard packageBreakdown"><h2>Paket özeti</h2>
      {data.enrollment && <div className="sprintPeriod portalPeriod" role="group" aria-label="Kayıt dönemi"><span>Başlangıç <strong>{data.enrollment.start_date ? formatDate(data.enrollment.start_date) : "Belirlenmedi"}</strong></span><span>Planlanan bitiş <strong>{data.enrollment.planned_end_date ? formatDate(data.enrollment.planned_end_date) : "Belirlenmedi"}</strong></span></div>}
        {!data.coursePackage&&!data.paymentPlan?<p className="guardianFinanceNotice">Kurs paketi henüz tanımlanmamış. Aşağıdaki ek borçlar varsa paket bilgisinden bağımsız olarak geçerlidir.</p>:null}
        <section className="guardianStats">
          <article className="guardianStat">
            <span>Paket</span>
            <strong>{data.coursePackage?.name || "Henüz tanımlanmadı"}</strong>
          </article>
          <article className="guardianStat">
            <span>Paket Ücreti</span>
            <strong>{financeReady?data.coursePackage||data.paymentPlan?formatMoney(price):"Tanımlanmadı":"Bilgi alınamadı"}</strong>
          </article>
          <article className="guardianStat">
            <span>Bu pakette ödenen</span>
            <strong>{financeReady?formatMoney(paid):"Bilgi alınamadı"}</strong>
          </article>

        </section>
        {financeReady&&price>0&&<><div className="vLine">Paket bakiyesi<b>{formatMoney(debt)}</b></div><progress className="spPaid" aria-label="Paket ödemesi" value={Math.min(price,Math.max(0,paid))} max={price}/></>}
        </section>
        {extras.rows.length>0?<section className="guardianCard guardianObligations" id="ek-borclar"><div className="guardianCardHeader"><div><small className="guardianCardEyebrow">EK BORÇLAR VE VADELER</small><h2>Paket dışı ödemeler</h2></div></div><div className="guardianObligationList">{extras.rows.map((item:any)=>{const state=installmentPresentation(item);return <article key={item.id}><div><strong>{item.title}</strong><small>Vade: {formatDate(item.due_date)}</small><StatusPill tone={state.tone}>{state.label}</StatusPill></div><dl><div><dt>Tutar</dt><dd>{formatMoney(Number(item.amount))}</dd></div><div><dt>Ödenen</dt><dd>{formatMoney(Number(item.paid_amount||0))}</dd></div><div><dt>Kalan</dt><dd>{formatMoney(state.remaining)}</dd></div></dl></article>;})}</div></section>:null}
        {financeReady && excess > 0 ? <p className="guardianCard">Paket tutarını aşan tahsilat: <strong>{formatMoney(excess)}</strong>. Çok dönemli ödemenizin kapsamı için kayıt açıklamanızı kontrol edebilirsiniz.</p> : null}
        {planResult.data && planResult.data.status!=="cancelled" ? (
          <section className="guardianCard" style={{ marginTop: 18 }}>
            <p className="guardianEyebrow">ÖDEME PLANI</p>
            <h2>Vade ve taksitler</h2>
            <div className="guardianTableWrap">
              <table className="guardianTable">
                <thead>
                  <tr>
                    <th>Taksit</th>
                    <th>Vade</th>
                    <th>Tutar</th>
                    <th>Kalan</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {installments.map((item: any) => (
                    <tr key={item.id}>
                      <td>{item.sequence_no}. taksit</td>
                      <td>{formatDate(item.due_date)}</td>
                      <td>{formatMoney(item.amount)}</td>
                      <td>{formatMoney(installmentPresentation(item).remaining)}</td>
                      <td><StatusPill tone={installmentPresentation(item).tone}>{installmentPresentation(item).label}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        {!previewGuardian && profile.organization_id ? <GuardianInvoiceList org={profile.organization_id} guardianId={profile.id} studentId={data.selected.id}/> : null}
        <section className="guardianCard courseHistory">
          <h2>Ödeme geçmişi</h2><p className="guardianSectionLead">Tüm dönemlerdeki tahsilatlarınız.</p>{history.length>0&&<div className="guardianTableWrap"><table className="guardianTable">
            <thead>
              <tr>
                <th>Tarih</th>
                <th>Tutar</th>
                <th>Yöntem</th>
                <th>Durum</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p: any) => (
                <tr key={p.id}>
                  <td>{formatDate(p.received_at)}</td>
                  <td>{formatMoney(p.amount)}{p.is_obligation_payment?<small style={{display:"block"}}>Ek borç tahsilatı</small>:null}</td>
                  <td>
                    {p.payment_method === "cash"
                      ? "Nakit"
                      : p.payment_method === "card"
                        ? "Kart"
                        : ["transfer","bank_transfer","eft"].includes(p.payment_method)
                          ? "Havale/EFT"
                          : "Diğer"}
                  </td>
                  <td>
                    <StatusPill
                      tone={paymentPresentation(p.payment_status).tone}
                    >
                      {paymentPresentation(p.payment_status).label}
                    </StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>}
          <HistoryPagination path="/veli-odemeler" page={data.historyPage||1} hasNext={data.historyHasNext||false} child={data.selected.id} previewGuardian={previewGuardian}/>
          {!history.length ? (
            <p className="guardianSectionLead">Henüz ödeme kaydı bulunmuyor.</p>
          ) : null}
        </section>{financeReady&&totalDebt<=0?<Link className="vBtn" href={`/veli-paneli?child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Ana sayfaya dön</Link>:<Link href={`/veli-talepleri?child=${data.selected.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>Ödeme bildiriminde bulun ›</Link>}</>}
      </div>
    </main>
  );
}
