type LessonBalance = {
  status?: string | null;
  enrollment_id?: string | null;
  renewal_start_date?: string | null;
  total_remaining_lessons?: number | null;
  remaining_lessons?: number | null;
};

export function lessonRightsEnded(student: LessonBalance) {
  return student.status === "active" && Boolean(student.enrollment_id) && !student.renewal_start_date &&
    (student.total_remaining_lessons ?? student.remaining_lessons) === 0;
}
