import { compensationEndDate, latestPlannedMakeupDate, makeupPlanLabel } from "@/lib/students/compensation-message";

export function compensationMessageDates(normalEnd: string | null, lessons: { lesson_date: string; status: string }[]) {
  const display = (date: string | null) => date ? makeupPlanLabel({ date }) : null;
  return {
    normal_bitis_tarihi: display(normalEnd),
    bitis_tarihi: display(compensationEndDate(normalEnd, lessons)),
    telafi_bitis_tarihi: display(latestPlannedMakeupDate(lessons)),
  };
}
