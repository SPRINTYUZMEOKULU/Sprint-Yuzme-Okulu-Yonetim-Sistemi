type LessonBalance = {
  status?: string | null;
  freeze_request_pending?: boolean;
  enrollment_id?: string | null;
  renewal_start_date?: string | null;
  total_remaining_lessons?: number | null;
  remaining_lessons?: number | null;
};

export function lessonRightsEnded(student: LessonBalance) {
  return student.status === "active" && !student.freeze_request_pending && Boolean(student.enrollment_id) && !student.renewal_start_date &&
    (student.total_remaining_lessons ?? student.remaining_lessons) === 0;
}
