import { compensationMessageDates } from "./compensation-fields";
import { makeupPlanLabel } from "../students/compensation-message";

export const recordLabels: Record<string,string> = {
  kayit_bitis_tarihi:"Kayıt bitiş tarihi",
  kayit_baslangic_tarihi:"Kayıt başlangıç tarihi",
  telafi_dahil_bitis:"Telafi dâhil bitiş",
  son_telafi_tarihi:"Son planlı telafi",
  ogrenci_adi:"Öğrenci adı soyadı",
  veli_adi:"Veli adı soyadı",
  ogrenci_no:"Öğrenci numarası",
  kayit_subesi:"Şube",
  kayit_grubu:"Grup",
};
type Period = {id:string;start_date:string|null;planned_end_date:string|null};
type Plan = {enrollment_id:string|null;start_date:string|null;normal_planned_end_date:string|null};
type Lesson = {lesson_date:string;status:string};
export function periodFields(period:Period, plan:Plan|undefined, lessons:Lesson[]|null) {
  const matched = plan?.enrollment_id===period.id ? plan : undefined;
  const start = matched?.start_date ?? period.start_date;
  const end = matched?.normal_planned_end_date ?? period.planned_end_date;
  const dates = lessons ? compensationMessageDates(end,lessons) : null;
  return {
    kayit_baslangic_tarihi:start ? makeupPlanLabel({date:start}) : null,
    kayit_bitis_tarihi:end ? makeupPlanLabel({date:end}) : null,
    telafi_dahil_bitis:end ? dates?.bitis_tarihi ?? null : null,
    son_telafi_tarihi:dates?.telafi_bitis_tarihi ?? null,
  };
}
