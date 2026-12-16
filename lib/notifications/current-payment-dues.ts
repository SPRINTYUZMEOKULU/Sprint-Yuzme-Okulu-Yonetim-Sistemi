import type { SupabaseClient } from "@supabase/supabase-js";
import { guardianPaymentReminder, isCollectedPayment, periodPackageBalance } from "@/lib/guardian/payment-summary";

export async function currentPaymentDues(db: SupabaseClient, org: string, today: string, studentIds?: string[]) {
  async function read(table: string, columns: string, filter: (query: any) => any) {
    const rows: any[] = [];
    for (let offset = 0; ; offset += 500) {
      const query = db.from(table).select(columns).eq("organization_id", org);
      const {data, error} = await filter(query).order("id").range(offset, offset + 499);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) return rows;
    }
  }
  const scope = (q: any, key = "student_id") => studentIds ? q.in(key, studentIds) : q;
  const [students, periods, packages, plans, receipts, installments, extras] = await Promise.all([
    read("students","id,first_name,last_name", q => scope(q.eq("status","active").eq("is_deleted",false),"id")),
    read("student_enrollments","id,student_id,package_id,package_price,payment_due_date,created_at", q => scope(q.eq("status","active"))),
    read("course_packages","id,price", q => q),
    read("student_payment_plans","id,enrollment_id,total_amount,status", q => scope(q)),
    read("student_payments","id,enrollment_id,student_id,amount,payment_status,cancelled_at", q => scope(q)),
    read("student_payment_installments","id,plan_id,due_date,amount,paid_amount,status", q => scope(q)),
    read("student_activity_logs","id,new_value", q => scope(q.eq("activity_type","financial_obligation_payment"))),
  ]);
  const byStudent = new Map(students.map(row => [row.id,row]));
  const byPackage = new Map(packages.map(row => [row.id,row]));
  const byPeriod = new Map(plans.filter(row => row.status !== "cancelled").map(row => [row.enrollment_id,row]));
  const extraIds = new Set<string>(extras.map(row => row.new_value?.payment_id));
  const result = new Map<string,{studentId:string; name:string; amount:number; dueDate:string}>();
  const seen = new Set<string>();
  for (const period of periods.sort((a,b) => String(b.created_at).localeCompare(String(a.created_at)))) {
    const student = byStudent.get(period.student_id);
    if (!student || seen.has(student.id)) continue;
    seen.add(student.id);
    const plan = byPeriod.get(period.id);
    const price = Number(plan?.total_amount ?? period.package_price ?? byPackage.get(period.package_id)?.price ?? 0);
    const paid = receipts.filter(row => row.enrollment_id === period.id && row.student_id === student.id && isCollectedPayment(row));
    const balance = periodPackageBalance(price, paid, extraIds);
    const reminder = guardianPaymentReminder(period, balance.remaining, installments.filter(row => row.plan_id === plan?.id), plan, today);
    if (reminder?.dueDate && reminder.dueDate <= today && reminder.amount > 0) {
      result.set(period.id,{studentId:student.id,name:[student.first_name,student.last_name].filter(Boolean).join(" "),amount:reminder.amount,dueDate:reminder.dueDate});
    }
  }
  return result;
}

export function paymentDueBody(name: string, amount: number) {
  return `${name || "Kursiyer"} · ${amount.toLocaleString("tr-TR")} TL ödeme bekleniyor.`;
}
