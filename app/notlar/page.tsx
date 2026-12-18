import "@/app/components/secondary-pages.css";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { requireProfile } from "@/lib/auth/profile";
import CompletedStudentNotes from "./completed-student-notes";
import AttendanceReminderPanel from "../yoklama/attendance-reminder-panel";
export const dynamic="force-dynamic";
export default async function NotesPage(){
  const profile=await requireProfile(["owner","admin","branch_manager","registration_staff","accounting","coach"]);
  const org = profile.organization_id;
  // The full roster is limited to organization administrators.
  const allowRoster = org && (profile.role === "owner" || profile.role === "admin");
  const roster = allowRoster && org
    ? await (await createClient()).from("students")
        .select("id,first_name,last_name,student_number")
        .eq("organization_id",org).eq("is_deleted",false).eq("status","active")
        .order("first_name").order("last_name")
    : null;
  return <main className="sprintSub">
    <header className="sprintSubHead">
      <Link href="/yoklama">← Yoklama</Link>
      <h1>Notlar</h1>
      <p>Seans notlarını ve hatırlatmaları takip edin.</p>
    </header>
    {roster?.error && <p role="alert">Öğrenciler yüklenemedi. Genel not ekleyebilirsiniz.</p>}
    {!allowRoster && <p>Öğrenciye özel not için yoklamada ilgili seansı açın.</p>}
    <AttendanceReminderPanel students={roster?.data || []} showCompleted/>
    {org && <CompletedStudentNotes organizationId={org}/>}
  </main>;
}
