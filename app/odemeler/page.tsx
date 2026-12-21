import { settingsAdmin } from "@/lib/settings/server";
import { loadEditedMessageBodies } from "@/lib/messaging/settings-catalog";
import FinanceQuickNav from "@/app/components/finance-quick-nav";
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

  const [result, messageBodies] = await Promise.all([
    loadPaymentCenter(organizationId).catch(() => null),
    loadEditedMessageBodies(profile.is_active ? settingsAdmin() : await createClient(), organizationId, ["payment", "renewal"]),
  ]);
  if (!result) return <main className="operationPage"><h1>Ödeme Merkezi</h1><p role="alert">Ödeme Merkezi yüklenemedi. <a href="/odemeler">Tekrar dene</a></p></main>;
  const { preparedStudents, validPayments } = result;

  const week = istanbulWeek();
  const dueView = query.gorunum === "bu-hafta-vade";
  const receivedView = query.gorunum === "bu-hafta-tahsilat";
  const directPayments = receivedView ? validPayments.filter(payment => weekPaymentReceived(payment, week)) : [];
  const names = new Map(preparedStudents.map(student => [student.id, [student.first_name, student.last_name].filter(Boolean).join(" ")]));
  const paymentRefreshKey = `payments-${validPayments.length}-${validPayments[0]?.id || "none"}`;

  return (
    <main className="operationPage">
      <header className="operationHeader">
        <div>
          <p>SPRİNTOS · FİNANS YÖNETİMİ</p>
          <h1>Ödeme Merkezi</h1>
          <span>
            Öğrenci ödemelerini, aktif paket tahsilatlarını, kayıt yenilemelerini,
            WhatsApp bildirimlerini ve kasa teslim süreçlerini tek merkezden yönetin.
          </span>
        </div>
      </header>

      <FinanceQuickNav />
      {result.lessonSyncFailed && <section className="operationCard" role="alert">
        Ders bakiyeleri güncellenemedi. Ders sayılarını kullanmadan önce <a href="/odemeler">ödemeleri yeniden yükleyin</a>.
      </section>}

      {receivedView ? <section className="operationCard">
        <h2>Bu hafta gelen ödemeler</h2>
        <p>{week.start} – {week.last}</p>
        {directPayments.length ? <ul>{directPayments.flatMap(payment => {
          const name = names.get(payment.student_id);
          return name ? [<li key={payment.id}><a href={`/ogrenciler/${payment.student_id}`}>{name}</a> · {payment.amount.toLocaleString("tr-TR")} TL · {new Date(payment.received_at!).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</li>] : [];
        })}</ul> : <p>Bu hafta kayıtlı tahsilat bulunamadı.</p>}
        <a href="/odemeler">Tüm ödemeleri göster</a>
      </section> : <>
      {dueView && <section className="operationCard"><h2>Bu hafta vadesi gelen ödemeler</h2><a href="/odemeler">Tüm ödemeleri göster</a></section>}
      <PaymentsClient
        key={paymentRefreshKey}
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
