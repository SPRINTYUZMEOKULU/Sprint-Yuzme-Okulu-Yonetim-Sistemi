import { requireProfile } from "@/lib/auth/profile";
import StudentsClient from "./students-client";
import { loadStudentCenter } from "./load-student-center";
export type { ScheduleRow } from "./load-student-center";
import "../dashboard.css";

export const dynamic = "force-dynamic";

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ gorunum?: string }> }) {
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

  const data = await loadStudentCenter(organizationId).catch(() => null);
  const query = await searchParams;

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
            Öğrenci listesi şu anda yüklenemedi.
          </div>
        </section>
      ) : (
        <StudentsClient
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
