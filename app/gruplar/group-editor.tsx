"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { updateGroupMulti } from "./update-group-multi";

type OptionItem = { id: string; name: string };
type CoachItem = { id: string; full_name: string | null };
type ScheduleItem = { id: string; weekday: number; start_time: string; end_time: string };
type GroupItem = { id: string; branch_id: string; level_id: string | null; name: string; capacity: number; course_type: string; description: string | null; primary_coach_id: string | null; public_registration: boolean };
type Props = { group: GroupItem; schedules: ScheduleItem[]; branches: OptionItem[]; levels: (OptionItem & { description?: string | null; is_active?: boolean })[]; coaches: CoachItem[] };

const dayNames = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const courseTypes = ["Çocuk Yüzme Kursu", "Yetişkin Yüzme Kursu", "Özel Ders", "Takım / Performans"];

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="editorSaveButton" disabled={pending}>{pending ? "Değişiklikler kaydediliyor..." : "Değişiklikleri Kaydet"}</button>;
}

function shortTime(value?: string | null) {
  return value ? String(value).slice(0, 5) : "";
}

export default function GroupEditor({ group, schedules, branches, levels, coaches }: Props) {
  const [opened, setOpened] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstSchedule = schedules[0];
  const unavailableCoach = group.primary_coach_id && !coaches.some(c => c.id === group.primary_coach_id);
  const initialWeekdays = useMemo(() => new Set(schedules.map((s) => s.weekday)), [schedules]);
  const hasDifferentTimes = useMemo(() => {
    const times = new Set(schedules.map((s) => `${shortTime(s.start_time)}-${shortTime(s.end_time)}`));
    return times.size > 1;
  }, [schedules]);
  const [selectedWeekdays, setSelectedWeekdays] = useState<Set<number>>(initialWeekdays);
  const [useDayTimes, setUseDayTimes] = useState(hasDifferentTimes);
  useEffect(() => {
    if (opened) dialogRef.current?.showModal();
  }, [opened]);

  const close = () => dialogRef.current?.close();

  const scheduleByDay = useMemo(() => {
    const map = new Map<number, ScheduleItem>();
    for (const schedule of schedules) {
      if (!map.has(schedule.weekday)) map.set(schedule.weekday, schedule);
    }
    return map;
  }, [schedules]);

  const defaultStart = shortTime(firstSchedule?.start_time);
  const defaultEnd = shortTime(firstSchedule?.end_time);

  function toggleWeekday(weekday: number, checked: boolean) {
    setSelectedWeekdays((current) => {
      const next = new Set(current);
      if (checked) next.add(weekday);
      else next.delete(weekday);
      return next;
    });
  }

  return <>
    <button type="button" className="editGroupButton" onClick={() => opened ? dialogRef.current?.showModal() : setOpened(true)}>Düzenle</button>
    <dialog ref={dialogRef} className="groupEditorDialog" onClick={(e) => e.target === e.currentTarget && close()}>
      {opened && <form action={updateGroupMulti} className="groupEditorForm">
        <input type="hidden" name="group_id" value={group.id} />
        <header className="groupEditorHeader"><div><span>EĞİTİM GRUBU DÜZENLEME</span><h2>{group.name}</h2><p>Aynı grupta günlere göre farklı ders saatleri tanımlayabilirsiniz. Mevcut seans kimlikleri korunur.</p></div><button type="button" className="groupEditorClose" onClick={close} aria-label="Pencereyi kapat">×</button></header>
        <div className="groupEditorBody">
          <fieldset className="courseTypeField"><legend>Kurs programları <small>Birden fazla seçebilirsiniz</small></legend><div className="courseTypeGrid">
            {courseTypes.map((type) => <label key={type} className={type === group.course_type ? "currentType" : ""}><input type="checkbox" name="course_types" value={type} defaultChecked={type === group.course_type} disabled={type === group.course_type} /><span><b>{type}</b>{type === group.course_type && <em>Mevcut grup</em>}</span>{type === group.course_type && <input type="hidden" name="course_types" value={type} />}</label>)}
          </div><p className="courseHelp">Ek kurs programı seçildiğinde aynı gün/saat planı yeni eğitim grubuna da uygulanır. Mevcut grubun öğrenci ve yoklama geçmişi korunur.</p></fieldset>

          <div className="editorGrid">
            <label>Şube<select name="branch_id" defaultValue={group.branch_id} required>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label>Seviye<select name="level_id" defaultValue={group.level_id || ""}><option value="">Tüm seviyeler</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}{l.is_active === false ? " (pasif · mevcut atama)" : ""}</option>)}</select><small>Aktif seviyeler ortak yönetim listesinden gelir.</small><Link href="/ayarlar/seviyeler" target="_blank" rel="noopener noreferrer" style={{fontSize: 12, color: "#1768ce"}}>Seviyeleri Yönet ↗</Link></label>
            <label>Ana eğitmen<select name="primary_coach_id" defaultValue={group.primary_coach_id || ""}><option value="">Eğitmen seçilmedi</option>
              {unavailableCoach && <option value={group.primary_coach_id!}>Mevcut atama geçersiz · eğitmen seçin veya atamayı kaldırın</option>}
              {coaches.map((c) => <option key={c.id} value={c.id}>{c.full_name || "İsimsiz eğitmen"}</option>)}</select></label>
            <label>Kontenjan<input type="number" name="capacity" min="1" max="50" defaultValue={group.capacity} required /></label>
            <label>Varsayılan başlangıç saati<input type="time" name="start_time" defaultValue={defaultStart} required /></label>
            <label>Varsayılan bitiş saati<input type="time" name="end_time" defaultValue={defaultEnd} required /></label>
            <label className="editorWide">Açıklama<textarea name="description" rows={3} defaultValue={group.description || ""} /></label>
          </div>

          <fieldset className="editorWeekdays"><legend>Ders günleri</legend>{[1, 2, 3, 4, 5, 6, 0].map((i) => <label key={i}><input type="checkbox" name="weekdays" value={i} defaultChecked={initialWeekdays.has(i)} onChange={(event) => toggleWeekday(i, event.target.checked)} /><span>{dayNames[i]}</span></label>)}</fieldset>

          <label className="dayTimeToggle">
            <input type="checkbox" name="use_day_times" checked={useDayTimes} onChange={(event) => setUseDayTimes(event.target.checked)} />
            <span><strong>Günlere göre farklı saat kullan</strong><small>Örneğin Salı–Perşembe 20:00, Cumartesi 19:00. Kapalıysa tüm seçili günlerde varsayılan saat kullanılır.</small></span>
          </label>

          {useDayTimes ? (
            <div className="dayScheduleEditor">
              <div className="dayScheduleHead"><strong>Gün bazlı ders saatleri</strong><span>Seçili her gün için başlangıç ve bitiş saatini belirleyin.</span></div>
              {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
                const day = dayNames[weekday];
                if (!selectedWeekdays.has(weekday)) return null;
                const schedule = scheduleByDay.get(weekday);
                return (
                  <div className="dayScheduleRow" key={weekday}>
                    <strong>{day}</strong>
                    <label>Başlangıç<input type="time" name={`day_start_${weekday}`} defaultValue={shortTime(schedule?.start_time) || defaultStart} required /></label>
                    <label>Bitiş<input type="time" name={`day_end_${weekday}`} defaultValue={shortTime(schedule?.end_time) || defaultEnd} required /></label>
                  </div>
                );
              })}
            </div>
          ) : null}

          <label className="editorPublishToggle"><input type="checkbox" name="public_registration" defaultChecked={group.public_registration} /><span><strong>Ön kayıt formunda göster</strong><small>Ön kayıt ekranı gün ve saatleri doğrudan bu seans planından çeker.</small></span></label>
        </div>
        <footer className="groupEditorFooter"><button type="button" className="editorCancelButton" onClick={close}>Vazgeç</button><SaveButton /></footer>
      </form>}
    </dialog>


  </>;
}
