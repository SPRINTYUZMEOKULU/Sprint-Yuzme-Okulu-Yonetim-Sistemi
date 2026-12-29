import {timed} from "@/lib/slow-operation";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth/profile";
import StudentsClient from "./students-client";
import { loadStudentCenter } from "./load-student-center";
export type { ScheduleRow } from "./load-student-center";
import "../dashboard.css";

export const dynamic = "force-dynamic";

async function StudentsPage({ searchParams }: { searchParams: Promise<{ gorunum?: string; grup?: string; durum?: string; status?: string }> }) {
  const profile = await requireProfile([
    "owner",
    "admin",
    "branch_manager",
    "registration_staff",
    "accounting",
    "coach",
  ]);

  const organizationId = profile.organization_id;

  if (!organizationId) {
    return (
      <main className="operationPage">
        <section className="operationCard">
          <div className="tableEmpty">
            Kullanıcının organizasyon bilgisi bulunamadı.
          </div>
        </section>
      </main>
    );
  }

  const query = await searchParams;
  if (query.status === "passive" || query.durum === "passive") redirect("/ogrenciler/pasif-merkezi");
  const data = await loadStudentCenter(organizationId).catch(() => null);
  const group = typeof query.grup === "string" ? query.grup : "";

  return (
    <main className="operationPage">
      <header className="operationHeader">
        <div>
          <p>SPRİNTOS · ÖĞRENCİ YÖNETİMİ</p>

          <h1>Öğrenci Merkezi</h1>

          <span>
            Öğrenci, iletişim, ders hakkı, telafi, kayıt yenileme
            ve ödeme takibini tek merkezden yönetin.
          </span>
        </div>
      </header>

      {!data ? (
        <section className="operationCard">
          <div className="tableEmpty">
            Öğrenci listesi şu anda yüklenemedi. <a href="">Tekrar dene</a>
          </div>
        </section>
      ) : group && !data.groups.some(item => item.id === group) ? (
        <section className="operationCard" role="status">Seçilen grup etkin değil veya erişilemiyor. <a href="/gruplar">Gruplara dön</a></section>
      ) : (
        <StudentsClient
          key={JSON.stringify([group, query.gorunum, query.durum])}
          initialGroup={group || "all"}
          students={data.preparedStudents}
          initialStatus={query.gorunum === "ders-hakki-bitenler" ? "lesson_ended" : "active"}
          passiveCount={data.passiveCount}
          canManageStart={["owner","admin","branch_manager","registration_staff","accounting"].includes(profile.role)}
          branches={data.branches}
          groups={data.groups}
          schedules={data.schedules}
        />
      )}
    </main>
  );
}

export default async function MeasuredPage(props:Parameters<typeof StudentsPage>[0]) {
  return timed("students",()=>StudentsPage(props));
}
