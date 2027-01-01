import { reconcile } from "./reconcile";
import { settingsAdmin } from "@/lib/settings/server";
import { loadEditedMessageBodies } from "@/lib/messaging/settings-catalog";
import PaymentHeader from "./payment-header";
import { requireProfile } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

import PaymentsClient from "./payments-client";
import { istanbulWeek, weekPaymentDue, weekPaymentReceived } from "@/lib/assistant/insights";
import { loadPaymentCenter } from "./load-payment-center";

import "../dashboard.css";

export const dynamic = "force-dynamic";

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
    "accounting",
  ]);

  const organizationId = profile.organization_id;

  if (!organizationId) {
    return (
      <main className="operationPage">
        <header className="operationHeader">
          <div>
            <p>SPRİNTOS · FİNANS</p>
            <h1>Ödeme Merkezi</h1>
          </div>
        </header>

        <section className="operationCard">
          <div className="tableEmpty">
            Organizasyon bilgisi bulunamadı.
          </div>
        </section>
      </main>
    );
  }

  const canSeeFinance=profile.is_active && ["owner","admin","accounting"].includes(profile.role);
  const [result, messageBodies, finance] = await Promise.all([
    loadPaymentCenter(organizationId).catch(() => null),
    loadEditedMessageBodies(profile.is_active ? settingsAdmin() : await createClient(), organizationId, ["payment", "renewal"]),
    canSeeFinance ? financeOverview(organizationId).catch(()=>null) : null,
  ]);
  if (!result) return <main className="operationPage"><h1>Ödeme Merkezi</h1><p role="alert">Ödeme Merkezi yüklenemedi. <a href="/odemeler">Tekrar dene</a></p></main>;
  const { preparedStudents, validPayments } = result;

  const audit = canSeeFinance && !query.student && (!query.gorunum || query.gorunum==="mutabakat")
    ? reconcile(preparedStudents,result.obligations) : null;
  const week = istanbulWeek();
  const dueView = query.gorunum === "bu-hafta-vade";
  const receivedView = query.gorunum === "bu-hafta-tahsilat";
  const directPayments = receivedView ? validPayments.filter(payment => weekPaymentReceived(payment, week)) : [];
  const names = new Map(preparedStudents.map(student => [student.id, [student.first_name, student.last_name].filter(Boolean).join(" ")]));


  return (
    <main className="operationPage">
      <PaymentHeader />
      {canSeeFinance && !finance && <p role="alert">Belge durumu ve işlem kayıtları okunamadı.</p>}
      {finance && !!finance.errors.length && <details className="operationCard"><summary>Son 24 saat · Kontrol gerektiren tahsilatlar ({finance.errors.length}{finance.errors.length===20?"+":""})</summary>
        {finance.errors.map(row=><p key={row.id}>{new Date(row.created_at).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul"})} · {row.reason}</p>)}</details>}
      {result.lessonSyncFailed && <section className="operationCard" role="alert">
        Ders bakiyeleri güncellenemedi. Ders sayılarını kullanmadan önce <a href="/odemeler">ödemeleri yeniden yükleyin</a>.
      </section>}

      {receivedView ? <section className="operationCard">
        <h2>Bu hafta gelen ödemeler</h2>
        <p>{week.start} – {week.last}</p>
        {directPayments.length ? <ul>{directPayments.flatMap(payment => {
          const name = names.get(payment.student_id);
          return name ? [<li key={payment.id}><a href={`/ogrenciler/${payment.student_id}?payment=history#odeme`}>{name}</a> · {payment.amount.toLocaleString("tr-TR")} TL · {new Date(payment.received_at!).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</li>] : [];
        })}</ul> : <p>Bu hafta kayıtlı tahsilat bulunamadı.</p>}
        <a href="/odemeler">Tüm ödemeleri göster</a>
      </section> : <>
      {dueView && <section className="operationCard"><h2>Bu hafta vadesi gelen ödemeler</h2><a href="/odemeler">Tüm ödemeleri göster</a></section>}
      {audit && <details id="mutabakat" className="operationCard" open={query.gorunum==="mutabakat"}>
        <summary style={{cursor:"pointer",fontWeight:700}}>Alacak mutabakatı · {audit.differences.length} aktif paket kontrol bekliyor</summary>
        <p>Aktif öğrenciler · Tüm şubeler · Liste filtrelerinden bağımsız</p>
        <p>Aktif paket bakiyesi <strong>{amount(audit.balance)}</strong> · Aynı döneme bağlı açık taksitler <strong>{amount(audit.current)}</strong></p>
        <p>Açık taksitler ile diğer açık kalemlerin toplamı <strong>{amount(audit.ledger)}</strong>. Bu toplama diğer dönemlere ait veya dönem bağlantısı olmayan {amount(audit.other)} taksit ve {amount(audit.extra)} ek borç dahildir.</p>
        <p>Paket bakiyesi ile açık taksitler aynı borcu içerebilir. İki toplamı birbirine eklemeyin. Farklar tahsilat öncesinde kontrol edilmelidir.</p>
        {audit.details.map(r=><details key={r.id} style={{padding:"10px 0",borderTop:"1px solid #dae5ee"}}>
          <summary style={{cursor:"pointer"}}>{r.name} · {r.balance!==r.current?"Paket farkı "+amount(r.balance-r.current):"Diğer açık kalemler"}</summary>
          <p>Paket {amount(r.balance)} · Aynı dönem taksiti {amount(r.current)} · Diğer taksitler {amount(r.other)} · Ek borç {amount(r.extra)}</p>
          <a href={"/ogrenciler/"+r.id+"#odeme"}>Öğrenci kartını incele</a>
        </details>)}
      </details>}
      <PaymentsClient
        referenceDay={new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"}).format(new Date())}
        invoiceLabels={finance?.labels}
        students={dueView ? preparedStudents.filter(student => weekPaymentDue(student, week)) : preparedStudents}
        payments={validPayments}
        messageBodies={messageBodies}
        currentProfileId={profile.id}
        initialStudentId={query.student || null}
        initialAction={
          query.action === "due"
            ? "due"
            : query.action === "payment"
              ? "payment"
              : null
        }
      />
      </>}
    </main>
  );
}

const tl = new Intl.NumberFormat("tr-TR",{minimumFractionDigits:0,maximumFractionDigits:2});
function amount(cents:number){return tl.format(cents/100)+" TL"}

async function financeOverview(org:string){
  const db=settingsAdmin();
  async function pages<T>(read:(a:number,b:number)=>PromiseLike<{data:T[]|null,error:unknown}>, apply:(row:T)=>void){
    for(let offset=0;;offset+=500){
      const {data,error}=await read(offset,offset+499);
      if(error || !data) throw Error("finance");
      for(const row of data) apply(row);
      if(data.length<500) break;
    }
  }
  const labels:Record<string,string>={};
  const overrides:Record<string,string>={};
  const [,,errors]=await Promise.all([
    pages((a,b)=>db.from("payment_document_requests").select("payment_id,document_status,document_number,customer_completed_at,customer_consent_at,status").eq("organization_id",org).not("payment_id","is",null).neq("status","cancelled").order("updated_at",{ascending:false}).order("id").range(a,b),d=>{
      if(d.payment_id) labels[d.payment_id] ??= d.document_number ? "Kesildi" :
        ["failed","error"].includes(d.document_status) ? "Kontrol gerekli" :
        d.customer_completed_at && d.customer_consent_at ? "Bilgiler alındı" : "Belge bilgisi eksik";
    }),
    pages((a,b)=>db.from("manual_esmm_reconciliation").select("payment_id,verification_state").eq("organization_id",org).order("id").range(a,b),d=>{
      if(d.payment_id) overrides[d.payment_id]=d.verification_state==="verified"?"Kesildi":"Manuel kayıt kontrolü";
    }),
    db.from("sprint_collection_errors").select("id,created_at,reason").eq("organization_id",org).gte("created_at",new Date(Date.now()-86400000).toISOString()).order("created_at",{ascending:false}).limit(20)
  ]);
  if(errors.error) throw Error("finance");
  return {labels:Object.assign(labels,overrides),errors:errors.data};
}
