import { developmentReportTitle, developmentSections } from "@/lib/attendance/development-report";
import { loadGuardianPage, type GuardianPageQuery } from "@/lib/guardian/page-context";
import { formatDate } from "@/lib/guardian/data";
import { EmptyGuardian, GuardianHeader, GuardianIcon } from "@/app/veli-paneli/guardian-ui";
import "@/app/veli-paneli/veli.css";
import "@/app/veli-paneli/course-summary.css";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<GuardianPageQuery> }) {
  const { profile, data, previewGuardian } = await loadGuardianPage(await searchParams, "progress");
  const student = data.selected;
  const progressUnavailable = data.issues.some(issue => issue.startsWith("Gelişim"));

  return <main className="guardianShell">
    <GuardianHeader previewGuardian={previewGuardian} name={profile.full_name || "Değerli Velimiz"} issues={data.issues} students={data.students} selectedId={student?.id} />
    <div className="guardianContent">
      <h1>Gelişim notları</h1>{student&&<section className="vHero"><small>{student.first_name} {student.last_name}</small><h2>{student.swimming_level||"Seviye bekleniyor"}</h2>{data.progress.length?formatDate(data.progress[0].created_at)+" · Eğitmen notu":"Çalışma dönemi"}</section>}
      {!student ? <EmptyGuardian title="Bağlı öğrenci bulunamadı" text="Öğrenci bağlantısı tamamlandığında gelişim notları burada görünecek." /> :
        <section className="guardianCard courseProgress" aria-labelledby="progress-notes">
          <h2 id="progress-notes">{progressUnavailable?"Gelişim notları":data.progress.length?"Teknik değerlendirme":"İlk değerlendirme bekleniyor"}</h2>
          {progressUnavailable ? <p>Sayfayı yenileyerek tekrar deneyebilirsiniz.</p> :
            data.progress.length ? <ul className="courseProgressNotes">
              {data.progress.map(note => <li key={note.id} id={`not-${note.id}`}>
                <span className="courseProgressDate">{formatDate(note.created_at)}{note.author?.full_name ? ` · ${note.author.full_name}` : ""}</span>
                <h3>{note.target || "Gelişim notu"}</h3>
                <p>{note.target === developmentReportTitle && typeof note.note === "string"
                  ? note.note.split("\n").map((line: string, index: number) => (
                    <span key={index}>
                      {developmentSections.some((section) => section.label === line) ? <strong>{line}</strong> : /^.{1,60}\s+[0-5]\/5$/.test(line.trim())?<>{line}<progress max={5} value={Number(line.trim().slice(-3,-2))}/></>:line}
                      {"\n"}
                    </span>
                  ))
                  : note.note}</p>
              </li>)}
            </ul> : <p>Eğitmeniniz ilk raporu paylaştığında teknik değerlendirmeyi ve bir sonraki hedefi burada görebilirsiniz.</p>}
        </section>}
      {student&&<a className="vBtn" href={`/${data.progress.length?"veli-talepleri":"veli-devam"}?child=${student.id}${previewGuardian?"&previewGuardian="+encodeURIComponent(previewGuardian):""}`}>{data.progress.length?"Eğitmene soru sor":"Yoklamayı incele"}</a>}
    </div>
  </main>;
}
