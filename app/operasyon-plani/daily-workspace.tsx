import Link from "next/link";
import { Icons } from "@/app/components/dashboard-icons";
import { formatDisplayDate } from "@/lib/dates/display";
import { badgeColors, levelHue, levelKey } from "@/lib/personnel/plan-colors";
import LevelAssignment from "./level-assignment";
import PlanEditor from "./plan-editor";
import "./daily-workspace.css";

type Student = {
  id: string;
  name: string;
  ageLabel?: string;
  level: string | null;
  registrationState: string | null;
  attendance: string;
  expected: boolean;
};
type PlanGroup = {
  plannerHref: string;
  id: string;
  name: string;
  makeup: boolean;
  lane: string;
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
  onlyPresent: boolean;
  levels: string[];
  activeLevels: string[];
  hasError: boolean;
  metadataError: boolean;
};

const links = [
  ["/", "Ana Panel", Icons.dashboard], ["/ogrenciler", "Öğrenci Merkezi", Icons.users],
  ["/operasyon-plani", "Operasyon Planı", Icons.calendar], ["/yoklama", "Yoklama", Icons.check],
  ["/gruplar", "Gruplar", Icons.group], ["/ders-programi", "Ders Programı", Icons.clock],
  ["/telafi-yonetimi", "Telafi Merkezi", Icons.calendar], ["/ders-operasyonlari", "Yeni ders iptali", Icons.calendar],
] as const;

function plusDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export default function DailyWorkspace(p: Props) {
  const selected = p.slots.find((slot) => slot.id === p.slotId || slot.groups.some((group) => group.id === p.slotId)) || p.slots[0];
  const groups = selected?.groups || [];
  const published = groups.length > 0 && groups.every((group) => group.published);
  const incomplete = groups.some((group) => group.students === null);
  const levelBadge = (level: string) => <span key={levelKey(level)} className="planBadge" style={badgeColors(levelHue(level, p.levels), "level")}>{level}</span>;
  const url = (date: string, slot?: string) => {
    const params = new URLSearchParams({ kapsam: "gruplar", tarih: date });
    if (p.branchId) params.set("sube", p.branchId);
    if (p.onlyPresent) params.set("yoklama", "gelen");
    if (slot) params.set("oturum", slot);
    return `/operasyon-plani?${params}`;
  };
  const seasonQuery = new URLSearchParams({ tarih: p.date });
  if (p.branchId) seasonQuery.set("sube", p.branchId);
  if (selected) seasonQuery.set("oturum", selected.id);
  if (p.onlyPresent) seasonQuery.set("yoklama", "gelen");
  const shown = (group: PlanGroup) => group.students?.filter((student) => p.onlyPresent ? ["Geldi", "Geldi · Telafi"].includes(student.attendance) : student.expected && !student.registrationState);
  const assignmentQuery = new URLSearchParams({ atama: "1", tarih: p.date });
  if (p.branchId) assignmentQuery.set("sube", p.branchId);
  const firstRegularGroup = groups.find((group) => !group.makeup);
  if (firstRegularGroup) assignmentQuery.set("seans", firstRegularGroup.id);
  const roster = (rows: Student[]) => <ul className="planRoster">{rows.map((student) => <li key={student.id}>
    <div className="planStudentIdentity">
      <Link href={`/ogrenciler/${student.id}`}>{student.name}</Link>
      {student.ageLabel && <span className="sprintAge">{student.ageLabel}</span>}
      {student.level && levelBadge(student.level)}
    </div>
    <div className="planStudentStatus">
      {student.registrationState && <span>{student.registrationState}</span>}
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
        <div><h1><Icons.calendar />Operasyon Planı</h1></div>
        <nav className="planHeaderActions" aria-label="Tesis ve operasyon işlemleri">
          <Link className="planModuleLink" href={`/operasyon-plani?${assignmentQuery}`}><Icons.child />Eğitmen Atamaları</Link>
          <details className="planMoreActions">
            <summary>Diğer işlemler</summary>
            <div>
              <Link href={`/tesis-sezon-yonetimi?${seasonQuery}`}>Sezon Kapanışı ve Dondurma</Link>
              <Link href={`/operasyon-plani?kapsam=hafta&tarih=${p.date}`}>Haftalık Planlama</Link>
              <Link href={`/operasyon-plani?kapsam=tumu&tarih=${p.date}&gorunum=ogrenci`}>Kursiyer Yönetimi</Link>
              <Link href="/telafi-yonetimi">Telafi Merkezi</Link>
              <Link href={"/telafi-yonetimi?"+new URLSearchParams({iptal:p.date,sube:p.branchId||""}).toString()+"#planla"}>Telafi planla · {formatDisplayDate(p.date)}</Link>
              <Link href="/ders-operasyonlari">Yeni ders iptali</Link>
              <Link href={`/ders-operasyonlari/gecmis?tarih=${p.date}`}>İşlem Geçmişi</Link>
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
      <div className="planLayout">
        <aside className="planDayNav">
          <section className="planPanel planDaySessions">
            <h2><Icons.calendar />Günlük Seanslar</h2>
            <b className="planCurrentDate">{formatDisplayDate(p.date)}</b>
            <div className="planSlots">
              {p.slots.map((slot) => <Link key={slot.id} href={url(p.date, slot.id)} className="planSlot" aria-current={slot === selected ? "true" : undefined}>
                <b>{slot.start} – {slot.end}</b><small>{slot.branch} · {slot.groups.length} grup</small>
              </Link>)}
            </div>
            {!p.slots.length && <p>Planlanan seans yok.</p>}
          </section>
        </aside>
        {!selected ? <section className="planPanel"><h2>Bu tarihte planlanan seans yok.</h2><Link href="/ders-programi">Ders Programını Aç</Link></section> : <div className="planDetail">
          <section className="planPanel planSession" aria-label="Seans grupları" key={`${p.date}:${selected.id}:${p.onlyPresent}`}>
            <header>
              <div>
                <h2>{selected.start} – {selected.end}</h2>
                <p>{selected.branch} · {groups.length} grup {!p.metadataError && <>· {published ? "Yayımlandı" : "Planlandı"}</>}</p>
              </div>
              <Link className="planFilterLink" href={`/operasyon-plani?kapsam=gruplar&tarih=${p.date}&oturum=${selected.id}${p.branchId ? `&sube=${p.branchId}` : ""}${p.onlyPresent ? "" : "&yoklama=gelen"}`}>{p.onlyPresent ? "Tüm öğrenciler" : "Sadece gelenler"}</Link>
            </header>
            <div className="planGroups">
              {groups.map((group, index) => {
                const visible = shown(group) || [];
                const eligible = visible.filter((student) => student.expected);
                const paused = group.students?.filter((student) => student.registrationState) || [];
                return <details key={group.id} className="planGroup" open={index === 0 || undefined}>
                  <summary>
                    <span><strong>{group.name}</strong>{group.makeup && <small>Telafi</small>}</span>
                    <small>{group.students === null ? "Liste yüklenemedi" : `${p.onlyPresent ? visible.length : eligible.length} öğrenci`}</small>
                  </summary>
                  <div className="planGroupContent">
                    {group.students === null ? <p role="alert">Öğrenci listesi yüklenemedi.</p> : visible.length ? roster(visible) : <p>{p.onlyPresent ? "Gelen öğrenci kaydı yok." : "Bu grupta öğrenci yok."}</p>}
                    <details className="planGroupActions">
                      <summary>Grup işlemleri</summary>
                      <div className="planShortcuts">
                        <Link href={`/yoklama?date=${p.date}&scheduleId=${group.id}`}>Yoklamayı aç</Link>
                        <Link href={`/operasyon-plani?kapsam=gun&tarih=${p.date}&seans=${group.id}#seans-plani`}>Grup ayrıntıları</Link>
                        {!group.makeup && <Link href={`/operasyon-plani?${new URLSearchParams({ ...Object.fromEntries(assignmentQuery), seans: group.id })}`}>Eğitmen atamalarını aç</Link>}
                        {!group.makeup && <Link className="planDanger" href={`/ders-operasyonlari?tarih=${p.date}&seans=${group.id}`}>Ders iptali</Link>}
                        {!group.makeup && <Link href={group.plannerHref}>Telafi planla</Link>}
                        {!!eligible.length && !!p.activeLevels.length && <LevelAssignment key={p.date} groupName={group.name} students={eligible} levels={p.activeLevels} />}
                      </div>
                      {!p.onlyPresent && !!paused.length && <details className="planGroupActions"><summary>Pasif ve dondurulanlar ({paused.length})</summary>{roster(paused)}</details>}
                    </details>
                  </div>
                </details>;
              })}
            </div>
          </section>
          <details className="planPanel planSessionActions" key={`${p.date}:${selected.id}`}>
            <summary>Seans işlemleri</summary>
            <div className="planSessionTools">
              <section>
                <h2>Yayın ve seans notu</h2>
                <PlanEditor date={p.date} schedule={selected.id} operation="publish" disabled={p.metadataError || published} />
                <PlanEditor key={groups[0]?.note ?? ""} date={p.date} schedule={selected.id} operation="note" value={groups[0]?.note || ""} disabled={p.metadataError} />
              </section>
              <section>
                <h2>Kulvar Planı</h2>
                {groups.map((group) => <details className="planLane" key={group.id}>
                  <summary><b>{group.name}</b><small>{group.lane || "Kulvar atanmadı"}</small></summary>
                  <PlanEditor key={group.lane} date={p.date} schedule={group.id} operation="lane" value={group.lane} disabled={p.metadataError} />
                </details>)}
              </section>
              <section>
                <h2>Program işlemleri</h2>
                <div className="planShortcuts">
                  <Link href="/gruplar#yeni-grup">Yeni Grup Ekle</Link>
                  <Link href="/gruplar">Grupları Düzenle</Link>
                  <Link href="/ders-programi">Ders Programı</Link>
                  {groups.some((group) => !group.makeup) && <Link className="planDanger" href={`/ders-operasyonlari?tarih=${p.date}&seans=${groups.filter((group) => !group.makeup).map((group) => group.id).join(",")}`}>Seansı İptal Et</Link>}
                </div>
                {!groups.some((group) => group.makeup) && <PlanEditor date={p.date} schedule={selected.id} operation="copy" disabled={p.metadataError} />}
              </section>
            </div>
          </details>
        </div>}
      </div>
    </div>
  </main>;
}
