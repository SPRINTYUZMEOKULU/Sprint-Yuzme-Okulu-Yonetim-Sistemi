import Link from "next/link";
import { Icons } from "@/app/components/dashboard-icons";
import { formatDisplayDate } from "@/lib/dates/display";
import { badgeColors, coachHues, levelHue, levelKey } from "@/lib/personnel/plan-colors";
import LevelAssignment from "./level-assignment";
import PlanEditor from "./plan-editor";
import SessionAssignmentForm from "./session-assignment-form";
import "./daily-workspace.css";

type Coach = { id: string; name: string };
type Student = {
  id: string;
  name: string;
  level: string | null;
  coach?: Coach;
  registrationState: string | null;
  attendance: string;
  expected: boolean;
};
type PlanGroup = {
  id: string;
  name: string;
  makeup: boolean;
  lane: string;
  coaches: Coach[];
  groupLevel: string | null;
  courseType: string | null;
  students: Student[] | null;
  note: string | null;
  published: boolean;
};
export type DailySlot = { id: string; branch: string; start: string; end: string; groups: PlanGroup[] };
type Props = {
  date: string;
  slots: DailySlot[];
  branches: { id: string; name: string }[];
  branchId?: string;
  slotId?: string;
  assignmentId?: string;
  onlyPresent: boolean;
  levels: string[];
  activeLevels: string[];
  coaches: Coach[];
  coachIds: string[];
  hasError: boolean;
  metadataError: boolean;
  assignmentAction: Parameters<typeof SessionAssignmentForm>[0]["action"];
};

const week = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const links = [
  ["/", "Ana Panel", Icons.dashboard], ["/ogrenciler", "Öğrenci Merkezi", Icons.users],
  ["/operasyon-plani", "Operasyon Planı", Icons.calendar], ["/yoklama", "Yoklama", Icons.check],
  ["/gruplar", "Gruplar", Icons.group], ["/ders-programi", "Ders Programı", Icons.clock],
  ["/ders-operasyonlari", "Ders İptali ve Telafi", Icons.calendar],
] as const;

function plusDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function dayIndex(date: string) {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

export default function DailyWorkspace(p: Props) {
  const selected = p.slots.find((slot) => slot.id === p.slotId || slot.groups.some((group) => group.id === p.slotId)) || p.slots[0];
  const groups = selected?.groups || [];
  const assignment = groups.find((group) => group.id === p.assignmentId && !group.makeup) || groups.find((group) => !group.makeup);
  const students = groups.flatMap((group) => group.students || []).filter((student) => student.expected);
  const assigned = new Map([...groups.flatMap((group) => group.coaches), ...students.flatMap((student) => student.coach ? [student.coach] : [])]
    .map((coach) => [coach.id, coach.name]));
  const courseTypes = [...new Set(groups.map((group) => group.courseType).filter(Boolean))];
  const lanes = new Set(groups.map((group) => group.lane).filter(Boolean));
  const published = groups.length > 0 && groups.every((group) => group.published);
  const incomplete = groups.some((group) => group.students === null);
  const colors = coachHues(p.coachIds);
  const levelBadge = (level: string) => <span key={levelKey(level)} className="planBadge" style={badgeColors(levelHue(level, p.levels), "level")}>{level}</span>;
  const coachBadge = (coach: Coach) => <span key={coach.id} className="planBadge planCoachBadge" style={badgeColors(colors.get(coach.id) ?? 215, "coach")}>{coach.name}</span>;
  const url = (date: string, slot?: string, group?: string) => {
    const params = new URLSearchParams({ kapsam: "gruplar", tarih: date });
    if (p.branchId) params.set("sube", p.branchId);
    if (p.onlyPresent) params.set("yoklama", "gelen");
    if (slot) params.set("oturum", slot);
    if (group) params.set("ekip", group);
    return `/operasyon-plani?${params}`;
  };
  const seasonQuery = new URLSearchParams({ tarih: p.date });
  if (p.branchId) seasonQuery.set("sube", p.branchId);
  if (selected) seasonQuery.set("oturum", selected.id);
  if (p.onlyPresent) seasonQuery.set("yoklama", "gelen");
  const shown = (group: PlanGroup) => group.students?.filter((student) => p.onlyPresent ? ["Geldi", "Geldi · Telafi"].includes(student.attendance) : !student.registrationState);
  const roster = (rows: Student[]) => <ul className="planRoster">{rows.map((student) => <li key={student.id}>
    <div className="planStudentIdentity">
      <Link href={`/ogrenciler/${student.id}`}>{student.name}</Link>
      <div className="planStudentBadges">
        {student.level && levelBadge(student.level)}
        {student.coach && coachBadge(student.coach)}
      </div>
    </div>
    <div className="planStudentStatus">
      <span>{student.registrationState || (student.expected ? "Devam ediyor" : "Geçmiş kayıt")}</span>
      {student.attendance !== "—" && <span>{student.attendance}</span>}
    </div>
  </li>)}</ul>;

  return <main className="dailyWorkspace">
    <aside className="planRail">
      <nav aria-label="Operasyon menüsü">{links.map(([href, label, Icon]) =>
        <Link key={href} href={href} aria-current={href === "/operasyon-plani" ? "page" : undefined}><Icon />{label}</Link>
      )}</nav>
    </aside>
    <div className="planMain">
      <header className="planTitle">
        <div><h1><Icons.calendar />Operasyon Planı</h1><p>Seans, grup, seviye ve eğitmen atamalarını yönetin.</p></div>
        <nav className="planHeaderActions" aria-label="Tesis ve operasyon işlemleri">
          <Link className="planSeasonLink" href={`/tesis-sezon-yonetimi?${seasonQuery}`}><Icons.branch />Sezon Kapanışı ve Dondurma</Link>
          <details className="planMoreActions">
            <summary>Diğer işlemler</summary>
            <div>
              <Link href={`/operasyon-plani?kapsam=hafta&tarih=${p.date}`}>Haftalık Planlama</Link>
              <Link href={`/operasyon-plani?kapsam=tumu&tarih=${p.date}&gorunum=ogrenci`}>Kursiyer Yönetimi</Link>
              <Link href="/ders-operasyonlari">Ders İptali ve Telafi</Link>
              <Link href="/ders-operasyonlari/gecmis">İşlem Geçmişi</Link>
            </div>
          </details>
        </nav>
        <form action="/operasyon-plani" className="planFilters">
          <input type="hidden" name="kapsam" value="gruplar" />
          <Link href={url(plusDays(p.date, -1))} aria-label="Önceki gün">‹</Link>
          <label className="planDateField"><span>Tarih</span><input type="date" name="tarih" required defaultValue={p.date} /></label>
          <Link href={url(plusDays(p.date, 1))} aria-label="Sonraki gün">›</Link>
          <label className="planBranchField"><span>Şube / Havuz</span><select name="sube" defaultValue={p.branchId || ""}>
            <option value="">Tüm havuzlar</option>
            {p.branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select></label>
          {p.onlyPresent && <input type="hidden" name="yoklama" value="gelen" />}
          <button>Göster</button>
        </form>
      </header>
      {p.hasError && <p role="alert" className="planWarning">Planın bazı bilgileri yüklenemedi.</p>}
      {p.metadataError && <p role="alert" className="planWarning">Seans notu, yayın durumu ve tarihli kulvar bilgisi yüklenemedi.</p>}
      <section className="planStats" aria-label="Seans özeti">
        <div><Icons.group /><span><b>{groups.length} Grup</b><small>Bu seans</small></span></div>
        <div><Icons.users /><span><b>{incomplete ? "—" : students.length} Öğrenci</b><small>Bu seans</small></span></div>
        <div><Icons.child /><span><b>{assigned.size} Eğitmen</b><small>Atanmış</small></span></div>
        <div><Icons.levels /><span><b>{lanes.size} Kulvar</b><small>Planlandı</small></span></div>
        <div><Icons.shield /><span><b>{p.metadataError || !selected ? "—" : published ? "Yayımlandı" : "Planlandı"}</b><small>Seans durumu</small></span></div>
        {selected && <PlanEditor key={`${p.date}:${selected.id}:publish`} date={p.date} schedule={selected.id} operation="publish" disabled={p.metadataError || published} />}
      </section>
      <div className="planLayout">
        <aside className="planDayNav">
          <nav className="planPanel planCalendar" aria-label="Seans takvimi">
            <h2><Icons.calendar />Seans Takvimi</h2>
            <div className="planWeek">
              {week.map((day, index) => <Link key={day} href={url(plusDays(p.date, index - dayIndex(p.date)))} aria-label={day} aria-current={index === dayIndex(p.date) ? "date" : undefined}>
                <span className="planFullDay">{day}</span><span className="planShortDay" aria-hidden="true">{day.slice(0, 2)}</span>
              </Link>)}
            </div>
          </nav>
          <section className="planPanel planDaySessions">
            <h2><Icons.calendar />Günlük Seanslar</h2>
            <b className="planCurrentDate">{week[dayIndex(p.date)]}, {formatDisplayDate(p.date)}</b>
            <div className="planSlots">
              {p.slots.map((slot) => <Link key={slot.id} href={url(p.date, slot.id)} className="planSlot" aria-current={slot === selected ? "true" : undefined}>
                <b>{slot.start} – {slot.end}</b><small>{slot.branch} · {slot.groups.length} grup</small>
              </Link>)}
            </div>
            {!p.slots.length && <p>Planlanan seans yok.</p>}
          </section>
        </aside>
        {!selected ? <section className="planPanel"><h2>Bu tarihte planlanan seans yok.</h2><Link href="/ders-programi">Ders Programını Aç</Link></section> : <div className="planDetail">
          <section className="planPanel planSession" aria-label="Seans grupları">
            <header>
              <div className="planPoolIcon"><Icons.levels /></div>
              <div><h2>{selected.start} – {selected.end} <span>{courseTypes.length === 1 ? courseTypes[0] : "Seans Planı"}</span></h2><p>{selected.branch}</p></div>
              <details className="planNote" key={`${p.date}:${selected.id}`}>
                <summary><Icons.note /> Seans Notu</summary>
                <PlanEditor key={groups[0]?.note ?? ""} date={p.date} schedule={selected.id} operation="note" value={groups[0]?.note || ""} disabled={p.metadataError} />
              </details>
            </header>
            <div className="planRosterToolbar">
              <Link href={`/operasyon-plani?kapsam=gruplar&tarih=${p.date}&oturum=${selected.id}${p.branchId ? `&sube=${p.branchId}` : ""}${p.onlyPresent ? "" : "&yoklama=gelen"}`}>{p.onlyPresent ? "Tüm öğrencileri göster" : "Yalnızca gelenleri göster"}</Link>
            </div>
            <div className="planTableScroll"><table role="table">
              <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Grup / Seviye</th><th role="columnheader" scope="col">Eğitmen</th><th role="columnheader" scope="col">Öğrenci</th><th role="columnheader" scope="col">Kulvar</th><th role="columnheader" scope="col">Grup Durumu</th><th role="columnheader" scope="col">İşlemler</th></tr></thead>
              <tbody role="rowgroup">{groups.map((group) => {
                const levels = new Map((group.groupLevel ? [group.groupLevel] : (group.students || []).filter((student) => student.expected && student.level).map((student) => student.level!)).map((level) => [levelKey(level), level]));
                const level = levels.values().next().value;
                const sameLevel = (name: string) => [...new Map((group.students || []).filter((student) => student.expected && student.level && levelKey(student.level) === levelKey(name) && student.coach).map((student) => [student.coach!.id, student.coach!])).values()];
                const eligible = shown(group)?.filter((student) => student.expected) || [];
                const paused = group.students?.filter((student) => student.registrationState) || [];
                return <tr key={group.id} role="row" style={{ borderInlineStartColor: level ? `hsl(${levelHue(level, p.levels)} 65% 45%)` : undefined }}>
                  <th role="rowheader" className="planGroupCell" scope="row" style={{ borderInlineStartColor: level ? `hsl(${levelHue(level, p.levels)} 65% 45%)` : undefined }}>
                    <b>{group.name}</b><div className="planBadges">{[...levels.values()].map(levelBadge)}</div>
                  </th>
                  <td role="cell" className="planCoachCell"><span className="planCellLabel">Eğitmen</span>{group.coaches.length ? group.coaches.map(coachBadge) : <span className="planMissing">Ana eğitmen eksik</span>}
                    {[...levels.values()].map((name) => {
                      const people = sameLevel(name);
                      return people.length ? <div key={name} className="planLevelCoaches">{levelBadge(name)}{people.map(coachBadge)}</div> : null;
                    })}
                  </td>
                  <td role="cell" className="planRosterCell">{group.students === null ? "Yüklenemedi" : <details className="planRosterDetails"><summary>{p.onlyPresent ? shown(group)?.length : group.students.filter((student) => student.expected).length} öğrenci</summary>
                    <div className="planRosterPopover">{shown(group)?.length ? roster(shown(group)!) : <p>Öğrenci bulunamadı.</p>}
                      {!p.onlyPresent && !!paused.length && <details><summary>Pasif ve dondurulanlar ({paused.length})</summary>{roster(paused)}</details>}
                    </div>
                  </details>}</td>
                  <td role="cell" className="planLaneCell"><span className="planCellLabel">Kulvar</span>{group.lane || "Atanmadı"}</td>
                  <td role="cell" className="planStatusCell"><span className="planActive">{group.makeup ? "Telafi" : "Aktif"}</span></td>
                  <td role="cell" className="planActionsCell"><div className="planRowActions">
                    <Link href={`/yoklama?date=${p.date}&scheduleId=${group.id}`}>Yoklamayı aç</Link>
                    {!group.makeup && <Link href={`${url(p.date, selected.id, group.id)}#plan-assignment`}>Eğitmen ata</Link>}
                    <Link href={`/operasyon-plani?kapsam=gun&tarih=${p.date}&seans=${group.id}#seans-plani`}>Grup işlemleri</Link>
                    {!group.makeup && <Link className="planDanger" href={`/ders-operasyonlari?tarih=${p.date}&seans=${group.id}`}>Dersi iptal et</Link>}
                    {!!eligible.length && !!p.activeLevels.length && <LevelAssignment key={p.date} groupName={group.name} students={eligible} levels={p.activeLevels} />}
                  </div></td>
                </tr>;
              })}</tbody>
            </table></div>
          </section>
          <div className="planTools">
            <section className="planPanel" id="plan-assignment">
              <h2><Icons.child />Eğitmen Ataması</h2>
              {groups.filter((group) => !group.makeup).map((group) => <Link key={group.id} aria-current={group === assignment ? "true" : undefined} href={`${url(p.date, selected.id, group.id)}#plan-assignment`}>{group.name}</Link>)}
              {assignment && <SessionAssignmentForm key={`${p.date}:${assignment.id}`} action={p.assignmentAction} scheduleId={assignment.id} coaches={p.coaches} selectedCoachId={assignment.coaches[0]?.id || ""} />}
              {assignment && <Link href={`/operasyon-plani?atama=1&tarih=${p.date}&seans=${assignment.id}`}>Öğrenci bazında eğitmen ata</Link>}
            </section>
            <section className="planPanel">
              <h2><Icons.levels />Kulvar Planı</h2>
              {groups.map((group) => <details className="planLane" key={`${p.date}:${group.id}`}>
                <summary><b>{group.lane || "Kulvar ata"}</b><small>{group.name}</small></summary>
                <PlanEditor key={group.lane} date={p.date} schedule={group.id} operation="lane" value={group.lane} disabled={p.metadataError} />
              </details>)}
            </section>
            <section className="planPanel">
              <h2><Icons.approval />Hızlı İşlemler</h2>
              <div className="planShortcuts"><Link href="/gruplar#yeni-grup">Yeni Grup Ekle</Link><Link href="/gruplar">Grupları Düzenle</Link>
                <Link href="/ders-programi">Yeni Seans / Program</Link>
                {groups.some((group) => !group.makeup) && <Link className="planDanger" href={`/ders-operasyonlari?tarih=${p.date}&seans=${groups.filter((group) => !group.makeup).map((group) => group.id).join(",")}`}>Seansı İptal Et</Link>}
              </div>
              {!groups.some((group) => group.makeup) && <PlanEditor key={`${p.date}:${selected.id}:copy`} date={p.date} schedule={selected.id} operation="copy" disabled={p.metadataError} />}
            </section>
          </div>
        </div>}
      </div>
    </div>
  </main>;
}
