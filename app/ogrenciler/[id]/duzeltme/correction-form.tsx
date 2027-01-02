"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { applyManagerCorrection, saveStudentIdentity } from "./actions";
import { matchingGroupForSessions } from "@/lib/scheduling/group-day-match";

type Branch = { id: string; name: string };
type Group = { id: string; name: string; branch_id: string | null; course_type?: string | null };
type Package = {
  id: string;
  name: string;
  lesson_count: number | null;
  price: number | null;
};
type Schedule = {
  id: string;
  group_id: string | null;
  weekday: number | null;
  start_time: string | null;
  end_time: string | null;
};

type Props = {
  fileSection?:string;
  fromRegistration?:boolean;
  student: any;
  enrollment: any;
  attendancePlan: any;
  lastMakeupDate: string | null;
  makeupDateUnavailable: boolean;
  payment: any;
  branches: Branch[];
  groups: Group[];
  packages: Package[];
  schedules: Schedule[];
};

const DAYS: Record<number, string> = {
  1: "Pazartesi",
  2: "Salı",
  3: "Çarşamba",
  4: "Perşembe",
  5: "Cuma",
  6: "Cumartesi",
  7: "Pazar",
};

function normalizeIsoWeekday(value: unknown) {
  const day = Number(value);
  return day === 0 ? 7 : day;
}

function time(value?: string | null) {
  return String(value || "").slice(0, 5);
}

function money(value: unknown) {
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
  }).format(Number(value || 0));
}

function calculatePlannedEndDate(
  startDate: string,
  lessonCount: number,
  weekdays: number[],
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    lessonCount < 1 ||
    !weekdays.length
  )
    return "";
  const allowedDays = new Set(weekdays.map((day) => (day === 7 ? 0 : day)));
  const cursor = new Date(`${startDate}T12:00:00`);
  let remaining = lessonCount;
  let safety = 0;

  while (remaining > 0 && safety < 730) {
    if (allowedDays.has(cursor.getDay())) remaining -= 1;
    if (remaining > 0) cursor.setDate(cursor.getDate() + 1);
    safety += 1;
  }

  return remaining === 0
    ? `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`
    : "";
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      className="saveCorrection"
      type="submit"
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? (
        <>
          <span className="buttonSpinner" aria-hidden="true" />
          İşlem yapılıyor, lütfen bekleyin…
        </>
      ) : (
        "Düzeltmeyi kaydet"
      )}
    </button>
  );
}

export default function CorrectionForm({
  fileSection="", fromRegistration=false,
  student,
  enrollment,
  attendancePlan,
  lastMakeupDate,
  makeupDateUnavailable,
  payment,
  branches,
  groups,
  packages,
  schedules,
}: Props) {
  const [paymentFirst,setPaymentFirst]=useState(false);
  const [step,changeStep]=useState(1);
  const [diff,setDiff]=useState<string[][]>([]);
  const form=useRef<HTMLFormElement>(null);
  const baseline=useRef<Record<string,string>>({});
  function values(){
    const out:Record<string,string>={};
    form.current?.querySelectorAll<HTMLInputElement|HTMLSelectElement>(".correctionGrid [name]:not([type=hidden])").forEach(field=>{
      const label=field.closest("label")?.querySelector("span")?.textContent||field.name;
      out[label]=field instanceof HTMLSelectElement?field.selectedOptions[0]?.text||"—":field.value||"—";
    });
    out["Seanslar"]=selectedScheduleIds.map(id=>schedules.find(s=>s.id===id)).map(s=>s?DAYS[normalizeIsoWeekday(s.weekday)]+" "+time(s.start_time):"—").sort().join(", ")||"—";
    return out;
  }
  useEffect(()=>{
    baseline.current=values();
    if(location.hash==="#payment"){setPaymentFirst(true);changeStep(2)}
  },[]);
  useEffect(()=>{
    if(!paymentFirst||step!==2)return;
    const id=requestAnimationFrame(()=>document.getElementById("payment")?.scrollIntoView({block:"start",behavior:"instant"}));
    return ()=>cancelAnimationFrame(id);
  },[step,paymentFirst]);
  function advance(n:number){
    if(n===3){
      const now=values();
      if(matchingProgram)now["Grup"]=groups.find(g=>g.id===matchingProgram.groupId)?.name||now["Grup"];
      setDiff(Object.entries(now).filter(([k,v])=>baseline.current[k]!==v).map(([k,v])=>[k,baseline.current[k]||"—",v]));
    }
    changeStep(n);
    if(n!==2||!paymentFirst)requestAnimationFrame(()=>form.current?.scrollIntoView({block:"start"}));
  }
  const initialGroupId = String(
    enrollment?.group_id || student?.preferred_group_id || "",
  );
  const initialBranchId = String(
    enrollment?.branch_id ||
      student?.branch_id ||
      groups.find((g) => g.id === initialGroupId)?.branch_id ||
      "",
  );
  const initialIsoDays = Array.isArray(attendancePlan?.selected_weekdays)
    ? attendancePlan.selected_weekdays
        .map(normalizeIsoWeekday)
        .filter((day: number) => Number.isInteger(day) && day >= 1 && day <= 7)
    : [];

  const [branchId, setBranchId] = useState(initialBranchId);
  const [groupId, setGroupId] = useState(initialGroupId);
  const [packageId, setPackageId] = useState(
    String(enrollment?.package_id || student?.preferred_package_id || ""),
  );
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<string[]>(() =>
    (() => {
      const matching = schedules.filter((s) =>
        s.group_id === initialGroupId &&
        initialIsoDays.includes(normalizeIsoWeekday(s.weekday)),
      );
      const availableDays = new Set(matching.map((s) => normalizeIsoWeekday(s.weekday)));
      // Do not silently turn an existing three-day plan into a one-day plan.
      return availableDays.size === new Set(initialIsoDays).size
        ? matching.map((s) => s.id)
        : [];
    })(),
  );
  const [totalLessons, setTotalLessons] = useState(
    String(enrollment?.total_lessons || ""),
  );
  const [additionalLessons, setAdditionalLessons] = useState("0");
  const [startDate, setStartDate] = useState(
    String(enrollment?.start_date || ""),
  );

  const visibleGroups = useMemo(
    () => groups.filter((g) => !branchId || g.branch_id === branchId),
    [groups, branchId],
  );
  const visibleSchedules = useMemo(
    () => schedules.filter((s) => s.group_id === groupId),
    [schedules, groupId],
  );
  const matchingProgram = matchingGroupForSessions(
    branchId, groupId, selectedScheduleIds, groups, schedules,
  );

  async function submitCorrection(formData: FormData) {
    if (matchingProgram) {
      formData.set("group_id", matchingProgram.groupId);
      formData.delete("schedule_ids");
      matchingProgram.scheduleIds.forEach((id) => formData.append("schedule_ids", id));
    }
    await applyManagerCorrection(formData);
  }
  const selectedPackage = packages.find((p) => p.id === packageId) || null;
  const selectedWeekdays = useMemo(
    () =>
      Array.from(
        new Set(
          schedules
            .filter((schedule) => selectedScheduleIds.includes(schedule.id))
            .map((schedule) => normalizeIsoWeekday(schedule.weekday))
            .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7),
        ),
      ),
    [schedules, selectedScheduleIds],
  );
  const plannedEndDate = useMemo(
    () =>
      calculatePlannedEndDate(
        startDate,
        Number(totalLessons || 0) + Number(additionalLessons || 0),
        selectedWeekdays,
      ),
    [startDate, totalLessons, additionalLessons, selectedWeekdays],
  );

  function changePackage(nextId: string) {
    setPackageId(nextId);
    const next = packages.find((p) => p.id === nextId);
    if (next?.lesson_count) setTotalLessons(String(next.lesson_count));
  }

  return (
    <form ref={form} action={submitCorrection} className="correctionForm" onKeyDown={e=>{
      if(e.key==="Enter"&&e.target instanceof HTMLInputElement)e.preventDefault();
    }} onInvalidCapture={e=>{
      const field=e.target as HTMLElement;
      const n=Number(field.closest<HTMLElement>("[data-step]")?.dataset.step);
      if(n&&n!==step){e.preventDefault();changeStep(n);requestAnimationFrame(()=>field.focus())}
    }}>
      <div className="dfSteps"><input type="hidden" name="file_section" value={fileSection}/><input type="hidden" name="file_origin" value={fromRegistration?"registration":""}/><strong>{step===3?"Son kontrol":step===2&&paymentFirst?"Ödeme düzeltme":"Kesin kayıt düzeltme"}</strong><span>Adım {step} / 3</span></div>
      <input type="hidden" name="student_id" value={student.id} />
      <input type="hidden" name="enrollment_id" value={enrollment.id} />

      <section className="correctionSection" data-step="1" hidden={step!==1}>
        <div className="sectionHead">
          <div>
            <span>1 · KURSİYER</span>
            <h2>Öğrenci ve veli</h2>
          </div>
          <em>Mevcut kayıt korunur</em>
        </div>
        <div className="correctionGrid">
          <label>
            <span>Ad</span>
            <input
              name="first_name"
              defaultValue={student.first_name || ""}
              required
            />
          </label>
          <label>
            <span>Soyad</span>
            <input
              name="last_name"
              defaultValue={student.last_name || ""}
              required
            />
          </label>
          <label>
            <span>Doğum Tarihi</span>
            <input
              name="birth_date"
              type="date"
              defaultValue={student.birth_date || ""}
            />
          </label>
          <label>
            <span>Öğrenci Telefonu</span>
            <input name="phone" defaultValue={student.phone || ""} />
          </label>
          <label>
            <span>Öğrenci E-posta</span>
            <input
              name="email"
              type="email"
              defaultValue={student.email || ""}
            />
          </label>
          <label>
            <span>Veli Ad Soyad</span>
            <input
              name="guardian_name"
              defaultValue={student.guardian_name || ""}
            />
          </label>
          <label>
            <span>Veli Telefonu</span>
            <input
              name="guardian_phone"
              defaultValue={student.guardian_phone || ""}
            />
          </label>
          <label>
            <span>Veli E-posta</span>
            <input
              name="guardian_email"
              type="email"
              defaultValue={student.guardian_email || ""}
            />
          </label>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <button
            type="submit"
            formAction={saveStudentIdentity}
            formNoValidate
            className="saveCorrection"
          >
            Kimlik ve İletişim Bilgilerini Kaydet
          </button>
        </div>
        <div className="dfSteps"><button type="button" onClick={()=>advance(2)}>Pakete geç ›</button></div>
      </section>
      <section className="correctionSection" data-step="2" data-payment-first={paymentFirst} hidden={step!==2}>
        <div className="sectionHead">
          <div>
            <span>2 · KAYIT / PAKET</span>
            <h2>Paket ve seanslar</h2>
          </div>
          <em>Ödeme geçmişi silinmez</em>
        </div>
        <div className="correctionGrid">
          <label>
            <span>Şube</span>
            <select
              name="branch_id"
              value={branchId}
              onChange={(e) => {
                setBranchId(e.target.value);
                setGroupId("");
                setSelectedScheduleIds([]);
              }}
              required
            >
              <option value="">Şube seçin</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Grup</span>
            <select
              name="group_id"
              value={groupId}
              onChange={(e) => {
                const nextGroupId = e.target.value;
                setGroupId(nextGroupId);
                // Grup seçildiğinde grubun aktif programını doğrudan hesaba kat.
                // Yönetici isterse aşağıdaki seanslardan seçimleri daraltabilir.
                setSelectedScheduleIds(
                  schedules
                    .filter((schedule) => schedule.group_id === nextGroupId)
                    .map((schedule) => schedule.id),
                );
              }}
              required
            >
              <option value="">Grup seçin</option>
              {visibleGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Paket</span>
            <select
              name="package_id"
              value={packageId}
              onChange={(e) => changePackage(e.target.value)}
              required
            >
              <option value="">Paket seçin</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.lesson_count || "—"} ders · {money(p.price)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Toplam Ders</span>
            <input
              name="total_lessons"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={totalLessons}
              onChange={(e) => setTotalLessons(e.target.value)}
              required
            />
            <small className="fieldHelp">
              Yönetici özel ders sayısı girebilir. Girilen sayı ve seçili grup/seanslara göre bitiş tarihi otomatik hesaplanır.
            </small>
          </label>
          <label>
            <span>Ek Ders</span>
            <select name="additional_lessons" value={additionalLessons} onChange={(e) => setAdditionalLessons(e.target.value)}>
              <option value="0">Ek ders yok</option>
              <option value="1">+1 ders</option>
              <option value="2">+2 ders</option>
            </select>
            <small className="fieldHelp">Ek ders, toplam hakka ve otomatik bitiş hesabına eklenir.</small>
          </label>
          <label>
            <span>Başlangıç Tarihi</span>
            <input
              name="start_date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
          </label>
          <label>
            <span>Normal Paket Bitiş Tarihi</span>
            <input
              type="date"
              value={plannedEndDate}
              readOnly
              aria-readonly="true"
              className="calculatedField"
            />
            <small className="fieldHelp">
              Paket, ders sayısı, başlangıç veya seans değişince otomatik
              hesaplanır.
            </small>
          </label>
          <div>
            <strong>Bu Dönemin Son Planlanan Telafisi</strong>
            <p>{makeupDateUnavailable ? "Doğrulanamadı" : lastMakeupDate ? lastMakeupDate.split("-").reverse().join(".") : "Bu dönem için planlanmış telafi yok"}</p>
            {lastMakeupDate && <small>Telafi dahil planlanan bitiş: {(plannedEndDate > lastMakeupDate ? plannedEndDate : lastMakeupDate).split("-").reverse().join(".")}</small>}
          </div>
          <label>
            <span>Ödeme Vade Tarihi</span>
            <input
              name="payment_due_date"
              type="date"
              defaultValue={
                enrollment?.payment_due_date || enrollment?.start_date || ""
              }
            />
          </label>
        </div>

        {selectedPackage ? (
          <div className="packageHint">
            <strong>{selectedPackage.name}</strong>
            <span>
              {selectedPackage.lesson_count || "—"} ders · Paket fiyatı{" "}
              {money(selectedPackage.price)}. Mevcut tahsilatlar silinmez; kalan
              ödeme yeni paket fiyatına göre tekrar görünür.
            </span>
          </div>
        ) : null}

        <div className="scheduleBlock" id="payment">
          <div className="scheduleTitle"><strong>Ödeme Bilgileri</strong><span>Son ödeme kaydı yönetici denetimiyle düzeltilebilir.</span></div>
          {payment ? <div className="correctionGrid">
            <input type="hidden" name="payment_id" value={payment.id} />
            <label><span>Ödeme Tutarı</span><input name="payment_amount" type="number" min="0" step="0.01" defaultValue={payment.amount ?? ""} /></label>
            <label><span>Ödeme Yöntemi</span><select name="payment_method" defaultValue={payment.payment_method || "cash"}><option value="cash">Nakit</option><option value="card">Kart</option><option value="transfer">Havale / EFT</option><option value="other">Diğer</option></select></label>
            <label><span>Ödeme Durumu</span><select name="payment_status" defaultValue={payment.payment_status || "received"}><option value="received">Ödendi / Alındı</option><option value="pending">Bekliyor</option><option value="cancelled">İptal</option></select></label>
            <label><span>Ödeme Tarihi</span><input name="payment_received_at" type="datetime-local" defaultValue={payment.received_at ? String(payment.received_at).slice(0,16) : ""} /></label>
            <label style={{gridColumn:"1 / -1"}}><span>Ödeme Açıklaması</span><input name="payment_description" defaultValue={payment.description || ""} /></label>
          </div> : <div className="emptySchedules">Bu kayıt dönemine ait ödeme hareketi bulunmuyor. Ödeme vadesi paket alanından yine düzeltilebilir.</div>}
        </div>

        <div className="scheduleBlock">
          <div className="scheduleTitle">
            <strong>Ders gün / seansları</strong>
            <span>En az bir seans seçilmelidir.</span>
          </div>
          {initialIsoDays.length && !selectedScheduleIds.length && groupId === initialGroupId ? (
            <div className="emptySchedules" role="alert">
              Aktif katılım günleri bu gruptaki seanslarla uyuşmuyor. Günleri korumak için önce uygun grubu seçin.
            </div>
          ) : null}
          {visibleSchedules.length ? (
            <div className="scheduleChoices">
              {visibleSchedules.map((schedule) => {
                const checked = selectedScheduleIds.includes(schedule.id);
                return (
                  <label
                    key={schedule.id}
                    className={checked ? "selected" : ""}
                  >
                    <input
                      type="checkbox"
                      name="schedule_ids"
                      value={schedule.id}
                      checked={checked}
                      onChange={(e) =>
                        setSelectedScheduleIds((current) =>
                          e.target.checked
                            ? [...current, schedule.id]
                            : current.filter((id) => id !== schedule.id),
                        )
                      }
                    />
                    <strong>{DAYS[normalizeIsoWeekday(schedule.weekday)] || "Ders"}</strong>
                    <span>
                      {time(schedule.start_time)}-{time(schedule.end_time)}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="emptySchedules">
              Seçili grupta aktif ders seansı bulunamadı.
            </div>
          )}
          {matchingProgram ? (
            <p role="status">Seçilen günler kaydedilirken {groups.find((group) => group.id === matchingProgram.groupId)?.name} grubuyla otomatik eşleştirilecek.</p>
          ) : null}
        </div>
        <div className="dfSteps"><button type="button" onClick={()=>advance(1)}>‹ Öğrenci ve veli</button>
          <button type="button" onClick={()=>advance(3)}>Kontrole geç ›</button></div>
      </section>
      <section className="correctionSection auditSection" data-step="3" hidden={step!==3}>
        <div className="dfCompare"><b>Alan</b><b>Eski</b><b>Yeni</b>
        {diff.flatMap(([k,a,b])=>[<span key={k+"k"}>{k}</span>,<span key={k+"a"}>{a}</span>,<b key={k+"b"}>{b}</b>])}</div>
        {!diff.length&&<p>Alanlarda değişiklik yok.</p>}
        <div className="dfSteps"><button type="button" onClick={()=>advance(2)}>‹ Geri dön</button></div>
        <div className="sectionHead">
          <div>
            <span>3 · DENETİM KAYDI</span>
            <h2>Düzeltme gerekçesi</h2>
          </div>

        </div>
        <label className="reasonField">
          <span>En az 5 karakter</span>
          <textarea
            name="correction_reason"
            minLength={5}
            required
            placeholder="Örn: Kesin kayıt sırasında yanlış paket seçildi; gerçek paket 12 ders olmalıdır."
          />
        </label>
        <div className="lockNote">
          <b>🔒 Denetim kilidi:</b> Kaydettiğiniz düzeltmenin eski ve yeni
          değerleri öğrenci işlem geçmişine sabit kayıt olarak işlenir. Geçmiş
          kayıt silinmez; gerekiyorsa yeni bir düzeltme işlemi yapılır.
        </div>
        {step===3&&<><label className="dfConfirm"><input type="checkbox" required/> Değişiklikleri onaylıyorum.</label><SubmitButton /></>}
      </section>
    </form>
  );
}

