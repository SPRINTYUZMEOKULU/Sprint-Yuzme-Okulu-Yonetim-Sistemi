"use server";
import { lessonRightsEnded } from "@/lib/students/ended-lessons";
import { requireProfile } from "@/lib/auth/profile";
import { loadPaymentCenter } from "@/app/odemeler/load-payment-center";
import { loadStudentCenter } from "@/app/ogrenciler/load-student-center";
import { istanbulWeek, weekPaymentDue, weekPaymentReceived, type InsightKind } from "@/lib/assistant/insights";
import { assistantAccess } from "./access";
import { assistantModuleAllowed } from "./module-access";

type Row = { key: string; id: string; name: string; branch?: string | null; group?: string | null; amount?: number; date?: string };
export type InsightResult = { rows: Row[]; start: string; last: string; href: string } | { error: string };

export async function getAssistantInsight(kind: InsightKind): Promise<InsightResult> {
  if (!["due", "received", "ended"].includes(kind)) return { error: "Bu liste bulunamadı." };
  try {
    const access = await assistantAccess();
    const week = istanbulWeek();
    const { start, last } = week;
    if (!access || access.profile.role === "guardian") return { error: "Bu listeyi görüntüleme yetkiniz yok." };
    const role = access.profile.role;
    const org = access.profile.organization_id;
    if (role === "coach" || !await assistantModuleAllowed(access.userId, org, role, kind === "ended" ? "students" : "finance")) {
      return { error: "Bu listeyi görüntüleme yetkiniz yok." };
    }
    await requireProfile(["owner", "admin", "branch_manager", "registration_staff", "accounting"]);
    if (kind === "ended") {
      const { preparedStudents, lessonRightsIncomplete } = await loadStudentCenter(org);
      if (lessonRightsIncomplete) return { error: "Ders hakları doğrulanamadı. Tekrar deneyin." };
      const rows = preparedStudents.filter(lessonRightsEnded).map(s => ({
        key: s.id, id: s.id, name: [s.first_name, s.last_name].filter(Boolean).join(" "), branch: s.branch_name, group: s.group_name,
      }));
      return { rows, start, last, href: "/ogrenciler?gorunum=ders-hakki-bitenler" };
    }
    const { preparedStudents, validPayments } = await loadPaymentCenter(org);
    const href = `/odemeler?gorunum=${kind === "due" ? "bu-hafta-vade" : "bu-hafta-tahsilat"}`;
    if (kind === "due") {
      const rows = preparedStudents.flatMap(s => weekPaymentDue(s, week) && s.due_date ? [{
          key: s.id, id: s.id, name: [s.first_name, s.last_name].filter(Boolean).join(" "), branch: s.branch_name, amount: s.remaining_payment, date: s.due_date,
        }] : []).sort((a, b) => a.date.localeCompare(b.date));
      return { rows, start, last, href };
    }
    const students = new Map(preparedStudents.map(s => [s.id, s]));
    const rows = validPayments.flatMap(p => {
      const s = students.get(p.student_id);
      const date = weekPaymentReceived(p, week);
      return s && date ? [{
        key: p.id, id: s.id, name: [s.first_name, s.last_name].filter(Boolean).join(" "), amount: p.amount, date,
      }] : [];
    });
    return { rows, start, last, href };
  } catch {
    return { error: "Liste yüklenemedi. Tekrar deneyin." };
  }
}
