export function calculatePlannedEndDate(
  startDate: string,
  lessonCount: number,
  isoWeekdays: number[],
) {
  const allowedDays = new Set(isoWeekdays.map(day=>day===7?0:day));
  const cursor = new Date(`${startDate}T12:00:00Z`);
  let remaining = lessonCount;
  let safety = 0;

  while (remaining > 0 && safety < 730) {
    if (allowedDays.has(cursor.getUTCDay())) remaining -= 1;
    if (remaining > 0) cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety += 1;
  }

  return remaining === 0 ? cursor.toISOString().slice(0, 10) : null;
}


