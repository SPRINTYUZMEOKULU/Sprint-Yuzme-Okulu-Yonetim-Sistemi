export const approvalWhatsAppTables = {
  approval_request: "approval_requests",
  student_status: "student_status_change_requests",
  lesson_adjustment: "lesson_adjustment_requests",
} as const;

export type ApprovalWhatsAppSource = keyof typeof approvalWhatsAppTables;

export function canNotifyApproval(item: {
  request_type?: string | null;
  requested_status?: string | null;
  new_status?: string | null;
  new_values?: { status?: unknown } | null;
}) {
  return item.request_type !== "made_passive" && item.request_type !== "deactivate"
    && item.requested_status !== "passive" && item.new_status !== "passive"
    && item.new_values?.status !== "passive";
}
