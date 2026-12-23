export const presets:Record<string,string[]> = {
 coach:["dashboard.view","groups.view","schedule.view","attendance.view","attendance.take"],
 registration_staff:["dashboard.view","students.view","students.create","preregistration.view","preregistration.create","groups.view","schedule.view"],
 accounting:["dashboard.view","finance.view","finance.amounts_view","finance.cash_view","finance.debt_view","finance.payment_create"],
 branch_manager:["dashboard.view","students.view","groups.view","schedule.view","attendance.view","operations.view","branches.view"],
 admin:["dashboard.view","students.view","groups.view","schedule.view","attendance.view","operations.view","branches.view","staff.view","preregistration.view","reports.view"]
};